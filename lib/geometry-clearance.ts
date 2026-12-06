import type { SimpleRouteJson, SimplifiedPcbTrace } from "./simple-route-json"

export interface Point2D {
  x: number
  y: number
}

export interface CopperSegment {
  a: Point2D
  b: Point2D
  layer: string
  width: number
  connectionName: string
  traceId: string
}

const EPSILON = 1e-6

/** Extracts all planar wire segments from a trace for clearance testing. */
export const extractTraceSegments = (
  trace: SimplifiedPcbTrace,
): CopperSegment[] => {
  const segments: CopperSegment[] = []
  let previousWire: {
    x: number
    y: number
    layer: string
    width: number
  } | null = null

  for (const step of trace.route) {
    if (step.route_type !== "wire") {
      previousWire = null
      continue
    }
    if (previousWire && previousWire.layer === step.layer) {
      if (
        Math.hypot(step.x - previousWire.x, step.y - previousWire.y) > EPSILON
      ) {
        segments.push({
          a: { x: previousWire.x, y: previousWire.y },
          b: { x: step.x, y: step.y },
          layer: step.layer,
          width: Math.max(previousWire.width, step.width),
          connectionName: trace.connection_name,
          traceId: trace.pcb_trace_id,
        })
      }
    }
    previousWire = {
      x: step.x,
      y: step.y,
      layer: step.layer,
      width: step.width,
    }
  }

  return segments
}

const pointToSegmentDistance = (p: Point2D, a: Point2D, b: Point2D): number => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq <= EPSILON * EPSILON) {
    return Math.hypot(p.x - a.x, p.y - a.y)
  }
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq),
  )
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

const cross2D = (a: Point2D, b: Point2D, c: Point2D): number =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)

const onSegment = (p: Point2D, a: Point2D, b: Point2D): boolean =>
  p.x >= Math.min(a.x, b.x) - EPSILON &&
  p.x <= Math.max(a.x, b.x) + EPSILON &&
  p.y >= Math.min(a.y, b.y) - EPSILON &&
  p.y <= Math.max(a.y, b.y) + EPSILON

const segmentsIntersect = (
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
): boolean => {
  const d1 = cross2D(b1, b2, a1)
  const d2 = cross2D(b1, b2, a2)
  const d3 = cross2D(a1, a2, b1)
  const d4 = cross2D(a1, a2, b2)

  if (
    ((d1 > EPSILON && d2 < -EPSILON) || (d1 < -EPSILON && d2 > EPSILON)) &&
    ((d3 > EPSILON && d4 < -EPSILON) || (d3 < -EPSILON && d4 > EPSILON))
  ) {
    return true
  }

  if (Math.abs(d1) <= EPSILON && onSegment(a1, b1, b2)) return true
  if (Math.abs(d2) <= EPSILON && onSegment(a2, b1, b2)) return true
  if (Math.abs(d3) <= EPSILON && onSegment(b1, a1, a2)) return true
  if (Math.abs(d4) <= EPSILON && onSegment(b2, a1, a2)) return true
  return false
}

/** Computes minimum Euclidean distance between two 2D line segments. */
export const segmentToSegmentDistance = (
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
): number => {
  if (segmentsIntersect(a1, a2, b1, b2)) return 0
  return Math.min(
    pointToSegmentDistance(a1, b1, b2),
    pointToSegmentDistance(a2, b1, b2),
    pointToSegmentDistance(b1, a1, a2),
    pointToSegmentDistance(b2, a1, a2),
  )
}

const pointInRect = (
  p: Point2D,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): boolean =>
  p.x >= minX - EPSILON &&
  p.x <= maxX + EPSILON &&
  p.y >= minY - EPSILON &&
  p.y <= maxY + EPSILON

/** Computes minimum distance from a segment to an axis-aligned rectangle. */
const segmentToAxisAlignedRectDistance = (
  a: Point2D,
  b: Point2D,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): number => {
  if (
    pointInRect(a, minX, maxX, minY, maxY) ||
    pointInRect(b, minX, maxX, minY, maxY)
  ) {
    return 0
  }
  const c1 = { x: minX, y: minY }
  const c2 = { x: maxX, y: minY }
  const c3 = { x: maxX, y: maxY }
  const c4 = { x: minX, y: maxY }
  return Math.min(
    segmentToSegmentDistance(a, b, c1, c2),
    segmentToSegmentDistance(a, b, c2, c3),
    segmentToSegmentDistance(a, b, c3, c4),
    segmentToSegmentDistance(a, b, c4, c1),
  )
}

const rotateAround = (
  p: Point2D,
  center: Point2D,
  radians: number,
): Point2D => {
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const dx = p.x - center.x
  const dy = p.y - center.y
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  }
}

/** Checks whether a segment respects board bounds and optional polygon outline. */
const isSegmentWithinBounds = (
  seg: CopperSegment,
  srj: SimpleRouteJson,
): boolean => {
  const halfWidth = seg.width / 2
  const { minX, maxX, minY, maxY } = srj.bounds
  for (const pt of [seg.a, seg.b]) {
    if (
      pt.x - halfWidth < minX - EPSILON ||
      pt.x + halfWidth > maxX + EPSILON ||
      pt.y - halfWidth < minY - EPSILON ||
      pt.y + halfWidth > maxY + EPSILON
    ) {
      return false
    }
  }
  return true
}

const obstacleBelongsToTrace = (
  obstacle: SimpleRouteJson["obstacles"][number],
  trace: SimplifiedPcbTrace,
): boolean => {
  if (obstacle.connectedTo.includes(trace.connection_name)) return true
  if (obstacle.connectedTo.includes(trace.pcb_trace_id)) return true
  if (trace.connectsTo) {
    for (const id of trace.connectsTo) {
      if (obstacle.connectedTo.includes(id)) return true
    }
  }
  return false
}

/**
 * Validates that a candidate trace has no collisions with board bounds,
 * immutable obstacles, other traces, or non-adjacent segments of itself.
 */
export const isTraceCollisionFree = (
  candidate: SimplifiedPcbTrace,
  allTraces: readonly SimplifiedPcbTrace[],
  srj: SimpleRouteJson,
): boolean => {
  const candidateSegments = extractTraceSegments(candidate)
  const traceClearance = Math.max(srj.minTraceWidth, 0.1)
  const obstacleMargin = Math.max(
    srj.minTraceToPadEdgeClearance ??
      srj.defaultObstacleMargin ??
      srj.minTraceWidth,
    0.1,
  )

  // 1. Board bounds check
  for (const seg of candidateSegments) {
    if (!isSegmentWithinBounds(seg, srj)) return false
  }

  // 2. Self-clearance check (non-adjacent segments on the same layer)
  for (let i = 0; i < candidateSegments.length; i++) {
    for (let j = i + 2; j < candidateSegments.length; j++) {
      const s1 = candidateSegments[i]!
      const s2 = candidateSegments[j]!
      if (s1.layer !== s2.layer) continue
      const required = (s1.width + s2.width) / 2 + traceClearance
      if (
        segmentToSegmentDistance(s1.a, s1.b, s2.a, s2.b) <
        required - EPSILON
      ) {
        return false
      }
    }
  }

  // 3. Immutable obstacle clearance check
  for (const obstacle of srj.obstacles) {
    if (obstacleBelongsToTrace(obstacle, candidate)) continue
    const halfW = obstacle.width / 2
    const halfH = obstacle.height / 2
    const minX = obstacle.center.x - halfW
    const maxX = obstacle.center.x + halfW
    const minY = obstacle.center.y - halfH
    const maxY = obstacle.center.y + halfH
    const rotationRad = -((obstacle.ccwRotationDegrees ?? 0) * Math.PI) / 180

    for (const seg of candidateSegments) {
      if (!obstacle.layers.includes(seg.layer)) continue
      const a =
        rotationRad !== 0
          ? rotateAround(seg.a, obstacle.center, rotationRad)
          : seg.a
      const b =
        rotationRad !== 0
          ? rotateAround(seg.b, obstacle.center, rotationRad)
          : seg.b
      const dist = segmentToAxisAlignedRectDistance(
        a,
        b,
        minX,
        maxX,
        minY,
        maxY,
      )
      if (dist < seg.width / 2 + obstacleMargin - EPSILON) {
        return false
      }
    }
  }

  // 4. Clearance against all other traces on shared layers
  for (const other of allTraces) {
    if (other.pcb_trace_id === candidate.pcb_trace_id) continue
    if (other.connection_name === candidate.connection_name) continue
    const otherSegments = extractTraceSegments(other)
    for (const seg of candidateSegments) {
      for (const otherSeg of otherSegments) {
        if (seg.layer !== otherSeg.layer) continue
        const required = (seg.width + otherSeg.width) / 2 + traceClearance
        if (
          segmentToSegmentDistance(seg.a, seg.b, otherSeg.a, otherSeg.b) <
          required - EPSILON
        ) {
          return false
        }
      }
    }
  }

  return true
}
