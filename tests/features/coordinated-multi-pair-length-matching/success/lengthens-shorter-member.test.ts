import { expect, test } from "bun:test"
import {
  DifferentialPairSolver,
  measureConnectionLength,
  type DifferentialPairConstraints,
  type SimpleRouteJson,
  type SimplifiedPcbTrace,
} from "../../../../lib"

test("lengthens a shorter differential-pair member to meet length tolerance", () => {
  const srj: SimpleRouteJson = {
    layerCount: 2,
    minTraceWidth: 0.15,
    obstacles: [],
    bounds: { minX: -1, maxX: 14, minY: -5, maxY: 6 },
    connections: [
      {
        name: "dp_p",
        pointsToConnect: [
          { x: 0, y: 1, layer: "top" },
          { x: 10, y: 1, layer: "top" },
        ],
      },
      {
        name: "dp_n",
        pointsToConnect: [
          { x: 0, y: -1, layer: "top" },
          { x: 12, y: -1, layer: "top" },
        ],
      },
    ],
    traces: [
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_dp_p",
        connection_name: "dp_p",
        route: [
          { route_type: "wire", x: 0, y: 1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 10, y: 1, width: 0.2, layer: "top" },
        ],
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_dp_n",
        connection_name: "dp_n",
        route: [
          { route_type: "wire", x: 0, y: -1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 12, y: -1, width: 0.2, layer: "top" },
        ],
      },
    ],
  }
  const pairs: readonly DifferentialPairConstraints[] = [
    { connectionNames: ["dp_p", "dp_n"], lengthTolerance: 0.05 },
  ]

  const solver = new DifferentialPairSolver(srj, pairs)
  solver.solve()
  const output = solver.getOutput()

  const lenP = measureConnectionLength(
    output.traces!,
    "dp_p",
    output.layerCount,
  )
  const lenN = measureConnectionLength(
    output.traces!,
    "dp_n",
    output.layerCount,
  )
  expect(Math.abs(lenP - lenN)).toBeLessThanOrEqual(0.05 + 1e-5)
  expect(lenP).toBeGreaterThan(10)

  const traceP = output.traces!.find(
    (t: SimplifiedPcbTrace) => t.connection_name === "dp_p",
  )!
  expect(traceP.route[0]).toEqual(srj.traces![0]!.route[0])
  expect(traceP.route.at(-1)).toEqual(srj.traces![0]!.route.at(-1))

  const debug = solver.getDebugState()!
  expect(debug.pairs[0]!.status).toBe("matched")
  expect(debug.pairs[0]!.finalSkew).toBeLessThanOrEqual(0.05 + 1e-5)
})
