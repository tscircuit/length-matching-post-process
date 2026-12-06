import { expect, test } from "bun:test"
import {
  DifferentialPairSolver,
  type DifferentialPairConstraints,
  type SimpleRouteJson,
} from "../../../../lib"

test("produces identical deterministic output and preserves input immutability", () => {
  const buildInput = (): SimpleRouteJson => ({
    layerCount: 2,
    minTraceWidth: 0.15,
    obstacles: [],
    bounds: { minX: -1, maxX: 14, minY: -5, maxY: 6 },
    connections: [
      {
        name: "sig_p",
        pointsToConnect: [
          { x: 0, y: 1, layer: "top" },
          { x: 9.5, y: 1, layer: "top" },
        ],
      },
      {
        name: "sig_n",
        pointsToConnect: [
          { x: 0, y: -1, layer: "top" },
          { x: 11.5, y: -1, layer: "top" },
        ],
      },
    ],
    traces: [
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_sig_p",
        connection_name: "sig_p",
        route: [
          { route_type: "wire", x: 0, y: 1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 9.5, y: 1, width: 0.2, layer: "top" },
        ],
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_sig_n",
        connection_name: "sig_n",
        route: [
          { route_type: "wire", x: 0, y: -1, width: 0.2, layer: "top" },
          { route_type: "wire", x: 11.5, y: -1, width: 0.2, layer: "top" },
        ],
      },
    ],
  })
  const pairs: readonly DifferentialPairConstraints[] = [
    { connectionNames: ["sig_p", "sig_n"], lengthTolerance: 0.05 },
  ]

  const inputA = buildInput()
  const snapshotA = structuredClone(inputA)
  const solverA = new DifferentialPairSolver(inputA, pairs)
  solverA.solve()

  const inputB = buildInput()
  const solverB = new DifferentialPairSolver(inputB, pairs)
  solverB.solve()

  expect(inputA).toEqual(snapshotA)
  expect(solverA.getOutput()).toEqual(solverB.getOutput())
})
