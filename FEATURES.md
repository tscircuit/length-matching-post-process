# Features

## Implemented features

### Coordinated multi-pair length matching

Evaluates all supplied differential pairs in a single deterministic solver
invocation, measures routed centerline lengths (including layer transitions),
generates collision-free orthogonal meanders or detour reductions on either or
both pair members while treating obstacles and non-pair traces as immutable
copper, and validates the complete final SRJ before returning output.

This is the core solver behavior rather than an optional flag because every
`DifferentialPairSolver.solve()` call enforces the supplied pair constraints.

Representative tests:

- [lengthens a shorter pair member to meet tolerance](tests/features/coordinated-multi-pair-length-matching/success/lengthens-shorter-member.test.ts)
- [coordinates two nearby differential pairs without collisions](tests/features/coordinated-multi-pair-length-matching/success/coordinates-nearby-pairs.test.ts)
- [reroutes the longer member when the shorter member is blocked](tests/features/coordinated-multi-pair-length-matching/success/reroutes-longer-member-when-shorter-is-blocked.test.ts)
- [fails cleanly with diagnostic details on unsolvable geometry](tests/features/coordinated-multi-pair-length-matching/failure/unsolvable-geometry-fails-without-mutation.test.ts)

### Routed SRJ contract and validation

Validates explicit and deprecated embedded differential-pair constraints and
returns an independent complete SRJ without mutating inputs.

Representative tests:

- [returns an independent SRJ without mutating inputs](tests/features/routed-srj-pass-through/success/output-cloning.test.ts)
- [rejects invalid pair constraints](tests/features/explicit-differential-pair-constraints/failure/unknown-connection.test.ts)
