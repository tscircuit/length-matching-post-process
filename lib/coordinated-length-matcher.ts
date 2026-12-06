import {
  DEFAULT_LAYER_TRANSITION_LENGTH_MM,
  measureConnectionLength,
} from "./centerline-length"
import { isTraceCollisionFree } from "./geometry-clearance"
import {
  generateLengthenedTraceCandidates,
  generateShortenedTraceCandidates,
} from "./meander-candidate"
import type {
  DifferentialPairConstraints,
  SimpleRouteJson,
  SimplifiedPcbTrace,
} from "./simple-route-json"

const LENGTH_EPSILON = 1e-5

export interface PairDebugSummary {
  connectionNames: [string, string]
  lengthTolerance: number
  initialLengths: [number, number]
  finalLengths: [number, number]
  initialSkew: number
  finalSkew: number
  adjustedConnectionNames: string[]
  status: "already_matched" | "matched" | "failed"
}

export interface DifferentialPairDebugState {
  layerTransitionLengthMm: number
  pairs: PairDebugSummary[]
  obstacles: SimpleRouteJson["obstacles"]
  initialTraces: SimplifiedPcbTrace[]
  finalTraces: SimplifiedPcbTrace[] | null
}

const getTraceIndicesForConnection = (
  traces: readonly SimplifiedPcbTrace[],
  connectionName: string,
): number[] => {
  const indices: number[] = []
  for (let i = 0; i < traces.length; i++) {
    if (traces[i]!.connection_name === connectionName) {
      indices.push(i)
    }
  }
  return indices
}

const replaceTraceAt = (
  traces: readonly SimplifiedPcbTrace[],
  index: number,
  replacement: SimplifiedPcbTrace,
): SimplifiedPcbTrace[] => {
  const next = traces.slice()
  next[index] = replacement
  return next
}

interface PairCandidateOutcome {
  traces: SimplifiedPcbTrace[]
  adjustedConnections: string[]
}

/**
 * Generates deterministic candidate trace tables that satisfy a single
 * differential pair given the current working copper state.
 */
const generatePairCandidates = (
  pair: DifferentialPairConstraints,
  workingTraces: readonly SimplifiedPcbTrace[],
  srj: SimpleRouteJson,
  layerTransitionLengthMm: number,
): PairCandidateOutcome[] => {
  const [nameA, nameB] = pair.connectionNames
  const lenA = measureConnectionLength(
    workingTraces,
    nameA,
    srj.layerCount,
    layerTransitionLengthMm,
  )
  const lenB = measureConnectionLength(
    workingTraces,
    nameB,
    srj.layerCount,
    layerTransitionLengthMm,
  )
  const skew = Math.abs(lenA - lenB)
  if (skew <= pair.lengthTolerance + LENGTH_EPSILON) {
    return [{ traces: workingTraces.slice(), adjustedConnections: [] }]
  }

  const shorterName = lenA <= lenB ? nameA : nameB
  const longerName = lenA <= lenB ? nameB : nameA
  const requiredDelta = Math.max(0, skew - pair.lengthTolerance)
  // Aim for exact match (skew = 0) first, falling back to minimum delta
  // within tolerance if tight obstacles prevent full zero-skew match.
  const deltaTargets =
    pair.lengthTolerance > LENGTH_EPSILON
      ? [
          skew,
          Math.max(
            requiredDelta + LENGTH_EPSILON,
            skew - pair.lengthTolerance / 2,
          ),
        ]
      : [skew]

  const outcomes: PairCandidateOutcome[] = []
  const seenKeys = new Set<string>()

  const pushOutcome = (
    nextTraces: SimplifiedPcbTrace[],
    adjustedConnections: string[],
  ) => {
    const nextLenA = measureConnectionLength(
      nextTraces,
      nameA,
      srj.layerCount,
      layerTransitionLengthMm,
    )
    const nextLenB = measureConnectionLength(
      nextTraces,
      nameB,
      srj.layerCount,
      layerTransitionLengthMm,
    )
    if (Math.abs(nextLenA - nextLenB) > pair.lengthTolerance + LENGTH_EPSILON) {
      return
    }
    const key = JSON.stringify(
      pair.connectionNames.map((cn) =>
        nextTraces.filter((t) => t.connection_name === cn).map((t) => t.route),
      ),
    )
    if (seenKeys.has(key)) return
    seenKeys.add(key)
    outcomes.push({ traces: nextTraces, adjustedConnections })
  }

  // Strategy 1: lengthen the shorter member
  const shorterIndices = getTraceIndicesForConnection(
    workingTraces,
    shorterName,
  )
  for (const delta of deltaTargets) {
    for (const idx of shorterIndices) {
      const trace = workingTraces[idx]!
      const lengthened = generateLengthenedTraceCandidates(
        trace,
        delta,
        workingTraces,
        srj,
      )
      for (const candidate of lengthened) {
        pushOutcome(replaceTraceAt(workingTraces, idx, candidate), [
          shorterName,
        ])
      }
    }
  }

  // Strategy 2: shorten the longer member (and optionally lengthen the shorter
  // member if shortening alone overshoots or leaves residual skew).
  const longerIndices = getTraceIndicesForConnection(workingTraces, longerName)
  for (const longIdx of longerIndices) {
    const longTrace = workingTraces[longIdx]!
    const shortened = generateShortenedTraceCandidates(
      longTrace,
      skew,
      workingTraces,
      srj,
    )
    for (const shortLongCandidate of shortened) {
      const withShortenedLong = replaceTraceAt(
        workingTraces,
        longIdx,
        shortLongCandidate,
      )
      const nextLenA = measureConnectionLength(
        withShortenedLong,
        nameA,
        srj.layerCount,
        layerTransitionLengthMm,
      )
      const nextLenB = measureConnectionLength(
        withShortenedLong,
        nameB,
        srj.layerCount,
        layerTransitionLengthMm,
      )
      const remainingSkew = Math.abs(nextLenA - nextLenB)
      if (remainingSkew <= pair.lengthTolerance + LENGTH_EPSILON) {
        pushOutcome(withShortenedLong, [longerName])
      } else {
        const nowShorterName = nextLenA <= nextLenB ? nameA : nameB
        const nowShorterIndices = getTraceIndicesForConnection(
          withShortenedLong,
          nowShorterName,
        )
        for (const sIdx of nowShorterIndices) {
          const sTrace = withShortenedLong[sIdx]!
          const fixedCandidates = generateLengthenedTraceCandidates(
            sTrace,
            remainingSkew,
            withShortenedLong,
            srj,
            6,
          )
          for (const fixedTrace of fixedCandidates) {
            pushOutcome(
              replaceTraceAt(withShortenedLong, sIdx, fixedTrace),
              Array.from(new Set([longerName, nowShorterName])),
            )
          }
        }
      }
    }
  }

  return outcomes
}

/**
 * Validates the complete post-processed SRJ so a later candidate cannot
 * invalidate any earlier pair or violate clearance/immutability invariants.
 */
const validateFinalSolution = (
  initialSrj: SimpleRouteJson,
  finalTraces: readonly SimplifiedPcbTrace[],
  differentialPairs: readonly DifferentialPairConstraints[],
  layerTransitionLengthMm: number,
): string | null => {
  const initialTraces = initialSrj.traces ?? []
  if (finalTraces.length !== initialTraces.length) {
    return "Trace count changed during length matching."
  }

  const pairConnections = new Set(
    differentialPairs.flatMap((p) => p.connectionNames),
  )

  for (let i = 0; i < initialTraces.length; i++) {
    const initial = initialTraces[i]!
    const current = finalTraces[i]!
    if (
      current.pcb_trace_id !== initial.pcb_trace_id ||
      current.connection_name !== initial.connection_name
    ) {
      return `Trace identity changed for "${initial.pcb_trace_id}".`
    }
    if (!pairConnections.has(initial.connection_name)) {
      if (JSON.stringify(current) !== JSON.stringify(initial)) {
        return `Non-pair trace "${initial.connection_name}" was modified.`
      }
      continue
    }
    if (
      JSON.stringify(current) !== JSON.stringify(initial) &&
      !isTraceCollisionFree(current, finalTraces, initialSrj)
    ) {
      return `Adjusted trace "${current.connection_name}" violates board bounds or copper clearance.`
    }
  }

  for (const pair of differentialPairs) {
    const [nameA, nameB] = pair.connectionNames
    const lenA = measureConnectionLength(
      finalTraces,
      nameA,
      initialSrj.layerCount,
      layerTransitionLengthMm,
    )
    const lenB = measureConnectionLength(
      finalTraces,
      nameB,
      initialSrj.layerCount,
      layerTransitionLengthMm,
    )
    const skew = Math.abs(lenA - lenB)
    if (skew > pair.lengthTolerance + LENGTH_EPSILON) {
      return `Pair (${nameA}, ${nameB}) has final skew ${skew.toFixed(4)} mm exceeding tolerance ${pair.lengthTolerance} mm.`
    }
  }

  return null
}

/**
 * Coordinates length matching across all supplied differential pairs using
 * deterministic backtracking search so nearby pairs see and respect each
 * other's updated copper without collisions.
 */
export const coordinateDifferentialPairs = (
  inputSrj: SimpleRouteJson,
  differentialPairs: readonly DifferentialPairConstraints[],
  layerTransitionLengthMm = DEFAULT_LAYER_TRANSITION_LENGTH_MM,
): {
  outputSrj: SimpleRouteJson
  debugState: DifferentialPairDebugState
} => {
  const initialTraces = structuredClone(inputSrj.traces ?? [])

  // Pre-check that every differential pair member actually has at least one routed trace.
  for (const pair of differentialPairs) {
    for (const connectionName of pair.connectionNames) {
      if (
        getTraceIndicesForConnection(initialTraces, connectionName).length === 0
      ) {
        throw new Error(
          `Failed to match differential pair (${pair.connectionNames[0]}, ${pair.connectionNames[1]}): measured skew N/A, required tolerance ${pair.lengthTolerance} mm, reason: no routed trace exists for connection "${connectionName}".`,
        )
      }
    }
  }

  const initialLengthsByPair = differentialPairs.map(
    (pair): [number, number] => [
      measureConnectionLength(
        initialTraces,
        pair.connectionNames[0],
        inputSrj.layerCount,
        layerTransitionLengthMm,
      ),
      measureConnectionLength(
        initialTraces,
        pair.connectionNames[1],
        inputSrj.layerCount,
        layerTransitionLengthMm,
      ),
    ],
  )

  let deepestFailedPairIndex = 0
  let deepestFailedSkew = 0
  let deepestFailureReason =
    "no collision-free meander or reroute candidate fits within board bounds and obstacle clearances"
  let visitedStates = 0
  const maxSearchStates = 256

  const search = (
    pairIndex: number,
    workingTraces: SimplifiedPcbTrace[],
    adjustedByPair: string[][],
  ): { traces: SimplifiedPcbTrace[]; adjustedByPair: string[][] } | null => {
    if (pairIndex >= differentialPairs.length) {
      const validationError = validateFinalSolution(
        inputSrj,
        workingTraces,
        differentialPairs,
        layerTransitionLengthMm,
      )
      if (validationError === null) {
        return { traces: workingTraces, adjustedByPair }
      }
      deepestFailureReason = validationError
      return null
    }

    if (visitedStates >= maxSearchStates) {
      deepestFailureReason = `search budget exceeded (${maxSearchStates} coordinated states explored)`
      return null
    }
    visitedStates++

    const pair = differentialPairs[pairIndex]!
    const candidates = generatePairCandidates(
      pair,
      workingTraces,
      inputSrj,
      layerTransitionLengthMm,
    )

    if (candidates.length === 0) {
      if (pairIndex >= deepestFailedPairIndex) {
        deepestFailedPairIndex = pairIndex
        const lenA = measureConnectionLength(
          workingTraces,
          pair.connectionNames[0],
          inputSrj.layerCount,
          layerTransitionLengthMm,
        )
        const lenB = measureConnectionLength(
          workingTraces,
          pair.connectionNames[1],
          inputSrj.layerCount,
          layerTransitionLengthMm,
        )
        deepestFailedSkew = Math.abs(lenA - lenB)
      }
      return null
    }

    for (const candidate of candidates) {
      const solved = search(pairIndex + 1, candidate.traces, [
        ...adjustedByPair,
        candidate.adjustedConnections,
      ])
      if (solved) return solved
    }

    return null
  }

  const solved = search(0, structuredClone(initialTraces), [])
  if (!solved) {
    const failedPair = differentialPairs[deepestFailedPairIndex]!
    const [initA, initB] = initialLengthsByPair[deepestFailedPairIndex]!
    const reportedSkew =
      deepestFailedSkew > 0 ? deepestFailedSkew : Math.abs(initA - initB)
    throw new Error(
      `Failed to match differential pair (${failedPair.connectionNames[0]}, ${failedPair.connectionNames[1]}): measured skew ${reportedSkew.toFixed(4)} mm exceeds required tolerance ${failedPair.lengthTolerance} mm; reason: ${deepestFailureReason}.`,
    )
  }

  const outputSrj: SimpleRouteJson = {
    ...structuredClone(inputSrj),
    traces: structuredClone(solved.traces),
  }

  const pairSummaries: PairDebugSummary[] = differentialPairs.map((pair, i) => {
    const [initA, initB] = initialLengthsByPair[i]!
    const finalA = measureConnectionLength(
      solved.traces,
      pair.connectionNames[0],
      inputSrj.layerCount,
      layerTransitionLengthMm,
    )
    const finalB = measureConnectionLength(
      solved.traces,
      pair.connectionNames[1],
      inputSrj.layerCount,
      layerTransitionLengthMm,
    )
    const adjusted = solved.adjustedByPair[i] ?? []
    return {
      connectionNames: [...pair.connectionNames] as [string, string],
      lengthTolerance: pair.lengthTolerance,
      initialLengths: [initA, initB],
      finalLengths: [finalA, finalB],
      initialSkew: Math.abs(initA - initB),
      finalSkew: Math.abs(finalA - finalB),
      adjustedConnectionNames: adjusted,
      status: adjusted.length === 0 ? "already_matched" : "matched",
    }
  })

  return {
    outputSrj,
    debugState: {
      layerTransitionLengthMm,
      pairs: pairSummaries,
      obstacles: structuredClone(inputSrj.obstacles),
      initialTraces,
      finalTraces: structuredClone(solved.traces),
    },
  }
}
