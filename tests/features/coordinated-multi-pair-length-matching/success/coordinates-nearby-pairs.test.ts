import { expect, test } from "bun:test"
import {
  DifferentialPairSolver,
  measureConnectionLength,
  type DifferentialPairConstraints,
  type SimpleRouteJson,
} from "../../../../lib"
import { isTraceCollisionFree } from "../../../../lib/geometry-clearance"

test("coordinates two nearby differential pairs without collisions", () => {
  const srj: SimpleRouteJson = {
    layerCount: 2,
    minTraceWidth: 0.15,
    obstacles: [
      {
        type: "rect",
        layers: ["top"],
        center: { x: 5, y: 2.5 },
        width: 8,
        height: 0.6,
        connectedTo: [],
      },
    ],
    bounds: { minX: -1, maxX: 14, minY: -6, maxY: 4 },
    connections: [
      {
        name: "pair1_p",
        pointsToConnect: [
          { x: 0, y: 1.4, layer: "top" },
          { x: 10, y: 1.4, layer: "top" },
        ],
      },
      {
        name: "pair1_n",
        pointsToConnect: [
          { x: 0, y: 0.6, layer: "top" },
          { x: 12, y: 0.6, layer: "top" },
        ],
      },
      {
        name: "pair2_p",
        pointsToConnect: [
          { x: 0, y: -1.4, layer: "top" },
          { x: 10, y: -1.4, layer: "top" },
        ],
      },
      {
        name: "pair2_n",
        pointsToConnect: [
          { x: 0, y: -2.2, layer: "top" },
          { x: 12, y: -2.2, layer: "top" },
        ],
      },
    ],
    traces: [
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_pair1_p",
        connection_name: "pair1_p",
        route: [
          { route_type: "wire", x: 0, y: 1.4, width: 0.2, layer: "top" },
          { route_type: "wire", x: 10, y: 1.4, width: 0.2, layer: "top" },
        ],
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_pair1_n",
        connection_name: "pair1_n",
        route: [
          { route_type: "wire", x: 0, y: 0.6, width: 0.2, layer: "top" },
          { route_type: "wire", x: 12, y: 0.6, width: 0.2, layer: "top" },
        ],
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_pair2_p",
        connection_name: "pair2_p",
        route: [
          { route_type: "wire", x: 0, y: -1.4, width: 0.2, layer: "top" },
          { route_type: "wire", x: 10, y: -1.4, width: 0.2, layer: "top" },
        ],
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_pair2_n",
        connection_name: "pair2_n",
        route: [
          { route_type: "wire", x: 0, y: -2.2, width: 0.2, layer: "top" },
          { route_type: "wire", x: 12, y: -2.2, width: 0.2, layer: "top" },
        ],
      },
    ],
  }
  const pairs: readonly DifferentialPairConstraints[] = [
    { connectionNames: ["pair1_p", "pair1_n"], lengthTolerance: 0.1 },
    { connectionNames: ["pair2_p", "pair2_n"], lengthTolerance: 0.1 },
  ]

  const solver = new DifferentialPairSolver(srj, pairs)
  solver.solve()
  const output = solver.getOutput()

  for (const pair of pairs) {
    const [a, b] = pair.connectionNames
    const lenA = measureConnectionLength(output.traces!, a, output.layerCount)
    const lenB = measureConnectionLength(output.traces!, b, output.layerCount)
    expect(Math.abs(lenA - lenB)).toBeLessThanOrEqual(
      pair.lengthTolerance + 1e-5,
    )
  }

  for (const trace of output.traces!) {
    expect(isTraceCollisionFree(trace, output.traces!, output)).toBe(true)
  }
})
