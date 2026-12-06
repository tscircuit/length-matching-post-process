import { expect, test } from "bun:test"
import {
  DEFAULT_LAYER_TRANSITION_LENGTH_MM,
  DifferentialPairSolver,
  measureConnectionLength,
  type DifferentialPairConstraints,
  type SimpleRouteJson,
} from "../../../../lib"

test("includes via layer transitions consistently in centerline length matching", () => {
  // Both traces have 10 mm planar length, but via_n crosses 3 layer steps
  // (top -> bottom on a 4-layer board) twice, adding 6 * 0.2 = 1.2 mm.
  const srj: SimpleRouteJson = {
    layerCount: 4,
    minTraceWidth: 0.15,
    obstacles: [],
    bounds: { minX: -1, maxX: 12, minY: -5, maxY: 6 },
    connections: [
      {
        name: "via_p",
        pointsToConnect: [
          { x: 0, y: 1, layer: "top" },
          { x: 10, y: 1, layer: "top" },
        ],
      },
      {
        name: "via_n",
        pointsToConnect: [
          { x: 0, y: -1, layer: "top" },
          { x: 10, y: -1, layer: "top" },
        ],
      },
    ],
    traces: [
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_via_p",
        connection_name: "via_p",
        route: [
          { route_type: "wire", x: 0, y: 1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 10, y: 1, width: 0.2, layer: "top" },
        ],
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_via_n",
        connection_name: "via_n",
        route: [
          { route_type: "wire", x: 0, y: -1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 3, y: -1, width: 0.2, layer: "top" },
          {
            route_type: "via",
            x: 3,
            y: -1,
            from_layer: "top",
            to_layer: "bottom",
          },
          { route_type: "wire", x: 3, y: -1, width: 0.2, layer: "bottom" },
          { route_type: "wire", x: 7, y: -1, width: 0.2, layer: "bottom" },
          {
            route_type: "via",
            x: 7,
            y: -1,
            from_layer: "bottom",
            to_layer: "top",
          },
          { route_type: "wire", x: 7, y: -1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 10, y: -1, width: 0.2, layer: "top" },
        ],
      },
    ],
  }
  const pairs: readonly DifferentialPairConstraints[] = [
    { connectionNames: ["via_p", "via_n"], lengthTolerance: 0.05 },
  ]

  const initialLenN = measureConnectionLength(srj.traces!, "via_n", 4)
  expect(initialLenN).toBeCloseTo(
    10 + 6 * DEFAULT_LAYER_TRANSITION_LENGTH_MM,
    6,
  )

  const solver = new DifferentialPairSolver(srj, pairs)
  solver.solve()
  const output = solver.getOutput()

  const finalLenP = measureConnectionLength(output.traces!, "via_p", 4)
  const finalLenN = measureConnectionLength(output.traces!, "via_n", 4)
  expect(Math.abs(finalLenP - finalLenN)).toBeLessThanOrEqual(0.05 + 1e-5)
  expect(finalLenP).toBeCloseTo(finalLenN, 2)
})
