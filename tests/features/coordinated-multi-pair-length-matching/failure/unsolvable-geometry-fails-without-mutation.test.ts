import { expect, test } from "bun:test"
import {
  DifferentialPairSolver,
  type DifferentialPairConstraints,
  type SimpleRouteJson,
} from "../../../../lib"

test("reports connection names, skew, tolerance, and reason without mutating input when unsolvable", () => {
  const srj: SimpleRouteJson = {
    layerCount: 2,
    minTraceWidth: 0.2,
    obstacles: [],
    // Extremely tight Y bounds prevent any meander from fitting.
    bounds: { minX: 0, maxX: 20, minY: -0.6, maxY: 0.6 },
    connections: [
      {
        name: "blocked_p",
        pointsToConnect: [
          { x: 0, y: 0.25, layer: "top" },
          { x: 4, y: 0.25, layer: "top" },
        ],
      },
      {
        name: "blocked_n",
        pointsToConnect: [
          { x: 0, y: -0.25, layer: "top" },
          { x: 18, y: -0.25, layer: "top" },
        ],
      },
    ],
    traces: [
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_blocked_p",
        connection_name: "blocked_p",
        route: [
          { route_type: "wire", x: 0, y: 0.25, width: 0.2, layer: "top" },
          { route_type: "wire", x: 4, y: 0.25, width: 0.2, layer: "top" },
        ],
      },
      {
        type: "pcb_trace",
        pcb_trace_id: "trace_blocked_n",
        connection_name: "blocked_n",
        route: [
          { route_type: "wire", x: 0, y: -0.25, width: 0.2, layer: "top" },
          { route_type: "wire", x: 18, y: -0.25, width: 0.2, layer: "top" },
        ],
      },
    ],
  }
  const originalSnapshot = structuredClone(srj)
  const pairs: readonly DifferentialPairConstraints[] = [
    { connectionNames: ["blocked_p", "blocked_n"], lengthTolerance: 0.1 },
  ]

  const solver = new DifferentialPairSolver(srj, pairs)
  let caughtError: Error | null = null
  try {
    solver.solve()
  } catch (err) {
    caughtError = err as Error
  }

  expect(caughtError).toBeInstanceOf(Error)
  expect(caughtError!.message).toContain("blocked_p")
  expect(caughtError!.message).toContain("blocked_n")
  expect(caughtError!.message).toContain("14.0000")
  expect(caughtError!.message).toContain("0.1")
  expect(caughtError!.message).toContain("reason:")
  expect(srj).toEqual(originalSnapshot)
  expect(() => solver.getOutput()).toThrow()
})
