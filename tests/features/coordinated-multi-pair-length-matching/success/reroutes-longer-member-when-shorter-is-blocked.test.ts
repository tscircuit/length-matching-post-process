import { expect, test } from "bun:test"
import {
  DifferentialPairSolver,
  measureConnectionLength,
  type DifferentialPairConstraints,
  type SimpleRouteJson,
} from "../../../../lib"

test("reroutes the longer member when the shorter member has no meander room", () => {
  // Shorter member sits tightly sandwiched between two obstacles so it cannot
  // meander; longer member has a removable rectangular detour that can shorten.
  const srj: SimpleRouteJson = {
    layerCount: 2,
    minTraceWidth: 0.15,
    obstacles: [
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 2.5 },
        width: 10,
        height: 0.4,
        connectedTo: [],
      },
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 1.5 },
        width: 10,
        height: 0.4,
        connectedTo: [],
      },
    ],
    bounds: { minX: -1, maxX: 12, minY: -5, maxY: 4 },
    connections: [
      {
        name: "tight_p",
        pointsToConnect: [
          { x: 0, y: 2, layer: "top" },
          { x: 10, y: 2, layer: "top" },
        ],
      },
      {
        name: "detour_n",
        pointsToConnect: [
          { x: 0, y: -1, layer: "top" },
          { x: 10, y: -1, layer: "top" },
        ],
      },
    ],
    traces: [
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_tight_p",
        connection_name: "tight_p",
        route: [
          { route_type: "wire", x: 0, y: 2, width: 0.2, layer: "top" },
          { route_type: "wire", x: 10, y: 2, width: 0.2, layer: "top" },
        ],
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_detour_n",
        connection_name: "detour_n",
        route: [
          { route_type: "wire", x: 0, y: -1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 3, y: -1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 3, y: -3, width: 0.2, layer: "top" },
          { route_type: "wire", x: 7, y: -3, width: 0.2, layer: "top" },
          { route_type: "wire", x: 7, y: -1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 10, y: -1, width: 0.2, layer: "top" },
        ],
      },
    ],
  }
  const pairs: readonly DifferentialPairConstraints[] = [
    { connectionNames: ["tight_p", "detour_n"], lengthTolerance: 0.1 },
  ]

  const solver = new DifferentialPairSolver(srj, pairs)
  solver.solve()
  const output = solver.getOutput()

  const lenP = measureConnectionLength(
    output.traces!,
    "tight_p",
    output.layerCount,
  )
  const lenN = measureConnectionLength(
    output.traces!,
    "detour_n",
    output.layerCount,
  )
  expect(Math.abs(lenP - lenN)).toBeLessThanOrEqual(0.1 + 1e-5)
  expect(lenN).toBeLessThan(14)
})
