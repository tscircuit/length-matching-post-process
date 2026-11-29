import { expect, test } from "bun:test"
import { DifferentialPairSolver } from "../../../../lib"
import { createSimpleRouteJson } from "../../../fixtures/differential-pair-solver"

test("rejects duplicate unordered differential-pair constraints", () => {
  const simpleRouteJson = createSimpleRouteJson()

  expect(
    () =>
      new DifferentialPairSolver(simpleRouteJson, [
        {
          connectionNames: ["positive_trace", "negative_trace"],
          lengthTolerance: 0.1,
        },
        {
          connectionNames: ["negative_trace", "positive_trace"],
          lengthTolerance: 0.5,
        },
      ]),
  ).toThrow(
    'Differential pair at index 1 duplicates connection pair "negative_trace" and "positive_trace" already defined at index 0.',
  )
})
