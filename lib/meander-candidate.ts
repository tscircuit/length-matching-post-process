import type { WirePoint } from "./centerline-length"
import type { SimpleRouteJson, SimplifiedPcbTrace } from "./simple-route-json"
import { isTraceCollisionFree } from "./geometry-clearance"

const EPSILON = 1e-6

interface WireSegmentRef {
  startRouteIndex: number
  endRouteIndex: number
  start: WirePoint
  end: WirePoint
  length: number
}

const getStraightWireSegments = (
  trace: SimplifiedPcbTrace,
): WireSegmentRef[] => {
  const refs: WireSegmentRef[] = []
  for (let i = 0; i < trace.route.length - 1; i++) {
    const a = trace.route[i]!
    const b = trace.route[i + 1]!
    if (a.route_type !== "wire" || b.route_type !== "wire") continue
    if (a.layer !== b.layer) continue
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length > EPSILON) {
      refs.push({
        startRouteIndex: i,
        endRouteIndex: i + 1,
        start: a,
        end: b,
        length,
      })
    }
  }
  return refs
}

const roundCoord = (value: number): number => Math.round(value * 1e6) / 1e6

/**
 * Builds an orthogonal serpentine meander along a straight wire segment that
 * adds `extraLength` mm of exact centerline length using `bumpCount` rectangular
 * detours protruding on `side` (+1 or -1) of the segment normal.
 */
const buildMeanderPoints = (
  seg: WireSegmentRef,
  extraLength: number,
  bumpCount: number,
  side: 1 | -1,
  minPitch: number,
): WirePoint[] | null => {
  if (extraLength <= EPSILON || bumpCount < 1) return null
  const bumpHeight = extraLength / (2 * bumpCount)
  if (bumpHeight <= EPSILON) return null

  const usableLength = seg.length - 2 * minPitch
  const requiredSpan = (2 * bumpCount - 1) * minPitch
  if (usableLength < requiredSpan - EPSILON) return null

  const bumpWidth = Math.min(
    Math.max(minPitch, usableLength / (2 * bumpCount)),
    usableLength / (2 * bumpCount - 1),
  )
  const totalOccupied = bumpCount * bumpWidth + (bumpCount - 1) * minPitch
  if (totalOccupied > usableLength + EPSILON) return null

  const startOffset = (seg.length - totalOccupied) / 2
  const tx = (seg.end.x - seg.start.x) / seg.length
  const ty = (seg.end.y - seg.start.y) / seg.length
  const nx = -ty * side
  const ny = tx * side
  const width = seg.start.width
  const layer = seg.start.layer

  const points: WirePoint[] = []
  const makePt = (along: number, normal: number): WirePoint => ({
    route_type: "wire",
    x: roundCoord(seg.start.x + tx * along + nx * normal),
    y: roundCoord(seg.start.y + ty * along + ny * normal),
    width,
    layer,
  })

  for (let b = 0; b < bumpCount; b++) {
    const enterAlong = startOffset + b * (bumpWidth + minPitch)
    const exitAlong = enterAlong + bumpWidth
    points.push(makePt(enterAlong, 0))
    points.push(makePt(enterAlong, bumpHeight))
    points.push(makePt(exitAlong, bumpHeight))
    points.push(makePt(exitAlong, 0))
  }

  return points
}

const spliceMeanderIntoTrace = (
  trace: SimplifiedPcbTrace,
  seg: WireSegmentRef,
  insertedPoints: WirePoint[],
): SimplifiedPcbTrace => ({
  ...trace,
  route: [
    ...trace.route.slice(0, seg.startRouteIndex + 1),
    ...insertedPoints,
    ...trace.route.slice(seg.endRouteIndex),
  ],
})

/**
 * Generates deterministic collision-free lengthened candidate traces for a
 * single trace that add `targetDelta` mm of centerline length.
 *
 * Candidates are ordered by minimal protrusion height and fewest bumps, with
 * deterministic tie-breaking by segment index and normal direction.
 */
export const generateLengthenedTraceCandidates = (
  trace: SimplifiedPcbTrace,
  targetDelta: number,
  allTraces: readonly SimplifiedPcbTrace[],
  srj: SimpleRouteJson,
  maxCandidates = 16,
): SimplifiedPcbTrace[] => {
  if (targetDelta <= EPSILON) return [structuredClone(trace)]

  const segments = getStraightWireSegments(trace)
  const clearance = Math.max(srj.minTraceWidth, 0.1)
  const candidates: Array<{ score: number; trace: SimplifiedPcbTrace }> = []

  for (const [segIdx, seg] of segments.entries()) {
    const minPitch = seg.start.width + clearance
    const maxBumps = Math.min(
      12,
      Math.max(1, Math.floor((seg.length - 2 * minPitch) / (2 * minPitch)) + 1),
    )

    for (let bumpCount = 1; bumpCount <= maxBumps; bumpCount++) {
      const bumpHeight = targetDelta / (2 * bumpCount)
      for (const side of [1, -1] as const) {
        const inserted = buildMeanderPoints(
          seg,
          targetDelta,
          bumpCount,
          side,
          minPitch,
        )
        if (!inserted) continue
        const candidate = spliceMeanderIntoTrace(trace, seg, inserted)
        if (isTraceCollisionFree(candidate, allTraces, srj)) {
          // Prefer compact meanders that stay close to the trace centerline.
          const score = bumpHeight * 10 + bumpCount * 0.5 + segIdx * 0.01
          candidates.push({ score, trace: candidate })
        }
      }
    }
  }

  // If no single segment could absorb the full delta, try splitting evenly
  // across two straight segments of the same trace.
  if (candidates.length === 0 && segments.length >= 2) {
    const halfDelta = targetDelta / 2
    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 1; j < segments.length; j++) {
        const segA = segments[i]!
        const segB = segments[j]!
        const pitchA = segA.start.width + clearance
        const pitchB = segB.start.width + clearance
        for (const sideA of [1, -1] as const) {
          const ptsA = buildMeanderPoints(segA, halfDelta, 1, sideA, pitchA)
          if (!ptsA) continue
          for (const sideB of [1, -1] as const) {
            const ptsB = buildMeanderPoints(segB, halfDelta, 1, sideB, pitchB)
            if (!ptsB) continue
            // Splice higher route index first so lower index stays valid.
            const firstSplice = spliceMeanderIntoTrace(trace, segB, ptsB)
            const combined = spliceMeanderIntoTrace(firstSplice, segA, ptsA)
            if (isTraceCollisionFree(combined, allTraces, srj)) {
              candidates.push({
                score: halfDelta * 10 + 2 + i * 0.01 + j * 0.001,
                trace: combined,
              })
            }
          }
        }
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score)
  return candidates.slice(0, maxCandidates).map((c) => c.trace)
}

/**
 * Generates deterministic collision-free shortened candidate traces for a
 * longer trace by collapsing removable single-layer detours toward a shorter
 * centerline while preserving endpoints, layers, and widths.
 */
export const generateShortenedTraceCandidates = (
  trace: SimplifiedPcbTrace,
  targetReduction: number,
  allTraces: readonly SimplifiedPcbTrace[],
  srj: SimpleRouteJson,
): SimplifiedPcbTrace[] => {
  if (targetReduction <= EPSILON) return []
  const candidates: SimplifiedPcbTrace[] = []

  // Try replacing a single-layer interior polyline slice [i..j] with a direct
  // segment if doing so shortens the trace and remains collision-free.
  for (let i = 0; i < trace.route.length - 2; i++) {
    const startPt = trace.route[i]!
    if (startPt.route_type !== "wire") continue
    for (let j = i + 2; j < trace.route.length; j++) {
      const endPt = trace.route[j]!
      if (endPt.route_type !== "wire") break
      if (endPt.layer !== startPt.layer) break
      const candidate: SimplifiedPcbTrace = {
        ...trace,
        route: [...trace.route.slice(0, i + 1), ...trace.route.slice(j)],
      }
      if (isTraceCollisionFree(candidate, allTraces, srj)) {
        candidates.push(candidate)
      }
    }
  }

  return candidates
}
