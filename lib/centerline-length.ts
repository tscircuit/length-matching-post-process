import type { SimplifiedPcbTrace } from "./simple-route-json"

/**
 * Default vertical transition length per copper-layer step in millimeters.
 * Standard 1.6 mm 2-layer board step is normalized to 0.2 mm per layer
 * transition step so multi-layer transitions contribute consistently to
 * centerline length regardless of board stackup metadata availability.
 */
export const DEFAULT_LAYER_TRANSITION_LENGTH_MM = 0.2

export type WirePoint = Extract<
  SimplifiedPcbTrace["route"][number],
  { route_type: "wire" }
>

/** Maps a canonical copper layer name to its 0-based vertical layer index. */
export const getLayerIndex = (layer: string, layerCount: number): number => {
  const normalized = layer.toLowerCase()
  const maxIndex = Math.max(1, layerCount - 1)
  if (normalized === "top") return 0
  if (normalized === "bottom") return maxIndex
  const innerMatch = /^inner(\d+)$/.exec(normalized)
  if (innerMatch) {
    const innerNumber = Number.parseInt(innerMatch[1]!, 10)
    if (Number.isFinite(innerNumber) && innerNumber >= 1) {
      return Math.min(innerNumber, Math.max(1, maxIndex - 1))
    }
  }
  return 0
}

/**
 * Computes the routed centerline length of a single SRJ trace in millimeters.
 *
 * Planar wire segments use Euclidean centerline distance. Via and
 * through_obstacle layer transitions contribute
 * `|layerIndex(to) - layerIndex(from)| * layerTransitionLengthMm`, and
 * jumpers contribute the Euclidean distance between `start` and `end`.
 */
export const measureTraceCenterlineLength = (
  trace: SimplifiedPcbTrace,
  layerCount: number,
  layerTransitionLengthMm = DEFAULT_LAYER_TRANSITION_LENGTH_MM,
): number => {
  let totalLength = 0
  let previousPoint: { x: number; y: number } | null = null

  for (const segment of trace.route) {
    if (segment.route_type === "wire") {
      if (previousPoint) {
        totalLength += Math.hypot(
          segment.x - previousPoint.x,
          segment.y - previousPoint.y,
        )
      }
      previousPoint = { x: segment.x, y: segment.y }
      continue
    }

    if (segment.route_type === "via") {
      if (previousPoint) {
        totalLength += Math.hypot(
          segment.x - previousPoint.x,
          segment.y - previousPoint.y,
        )
      }
      const layerDelta = Math.abs(
        getLayerIndex(segment.to_layer, layerCount) -
          getLayerIndex(segment.from_layer, layerCount),
      )
      totalLength += layerDelta * layerTransitionLengthMm
      previousPoint = { x: segment.x, y: segment.y }
      continue
    }

    if (segment.route_type === "jumper") {
      if (previousPoint) {
        totalLength += Math.hypot(
          segment.start.x - previousPoint.x,
          segment.start.y - previousPoint.y,
        )
      }
      totalLength += Math.hypot(
        segment.end.x - segment.start.x,
        segment.end.y - segment.start.y,
      )
      previousPoint = { x: segment.end.x, y: segment.end.y }
      continue
    }

    if (segment.route_type === "through_obstacle") {
      if (previousPoint) {
        totalLength += Math.hypot(
          segment.start.x - previousPoint.x,
          segment.start.y - previousPoint.y,
        )
      }
      totalLength += Math.hypot(
        segment.end.x - segment.start.x,
        segment.end.y - segment.start.y,
      )
      const layerDelta = Math.abs(
        getLayerIndex(segment.to_layer, layerCount) -
          getLayerIndex(segment.from_layer, layerCount),
      )
      totalLength += layerDelta * layerTransitionLengthMm
      previousPoint = { x: segment.end.x, y: segment.end.y }
    }
  }

  return totalLength
}

/**
 * Computes total routed centerline length (mm) across all traces belonging to
 * a connection name.
 */
export const measureConnectionLength = (
  traces: readonly SimplifiedPcbTrace[],
  connectionName: string,
  layerCount: number,
  layerTransitionLengthMm = DEFAULT_LAYER_TRANSITION_LENGTH_MM,
): number => {
  let total = 0
  for (const trace of traces) {
    if (trace.connection_name === connectionName) {
      total += measureTraceCenterlineLength(
        trace,
        layerCount,
        layerTransitionLengthMm,
      )
    }
  }
  return total
}
