import { expect, test } from "bun:test"
import {
  DifferentialPairSolver,
  measureConnectionLength,
  type DifferentialPairConstraints,
  type SimpleRouteJson,
  type SimplifiedPcbTrace,
} from "../../../../lib"

test("adjusts manually routed pair traces while leaving non-pair copper unchanged", () => {
  const srj: SimpleRouteJson = {
    layerCount: 2,
    minTraceWidth: 0.15,
    obstacles: [],
    bounds: { minX: -1, maxX: 14, minY: -6, maxY: 8 },
    connections: [
      {
        name: "manual_p",
        pointsToConnect: [
          { x: 0, y: 1, layer: "top" },
          { x: 9, y: 1, layer: "top" },
        ],
      },
      {
        name: "manual_n",
        pointsToConnect: [
          { x: 0, y: -1, layer: "top" },
          { x: 11, y: -1, layer: "top" },
        ],
      },
      {
        name: "clk_fixed",
        pointsToConnect: [
          { x: 0, y: 5, layer: "top" },
          { x: 12, y: 5, layer: "top" },
        ],
      },
    ],
    traces: [
      {
        type: "pcb_trace",
        pcb_trace_id: "manual_trace_p",
        connection_name: "manual_p",
        route: [
          { route_type: "wire", x: 0, y: 1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 4.5, y: 1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 9, y: 1, width: 0.2, layer: "top" },
        ],
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "manual_trace_n",
        connection_name: "manual_n",
        route: [
          { route_type: "wire", x: 0, y: -1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 11, y: -1, width: 0.2, layer: "top" },
        ],
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_clk_fixed",
        connection_name: "clk_fixed",
        route: [
          { route_type: "wire", x: 0, y: 5, width: 0.25, layer: "top" },
          { route_type: "wire", x: 12, y: 5, width: 0.25, layer: "top" },
        ],
      },
    ],
  }
  const originalNonPair = structuredClone(srj.traces![2]!)
  const pairs: readonly DifferentialPairConstraints[] = [
    { connectionNames: ["manual_p", "manual_n"], lengthTolerance: 0.1 },
  ]

  const solver = new DifferentialPairSolver(srj, pairs)
  solver.solve()
  const output = solver.getOutput()

  const lenP = measureConnectionLength(
    output.traces!,
    "manual_p",
    output.layerCount,
  )
  const lenN = measureConnectionLength(
    output.traces!,
    "manual_n",
    output.layerCount,
  )
  expect(Math.abs(lenP - lenN)).toBeLessThanOrEqual(0.1 + 1e-5)

  const outputNonPair = output.traces!.find(
    (t: SimplifiedPcbTrace) => t.connection_name === "clk_fixed",
  )
  expect(outputNonPair).toEqual(originalNonPair)
})
