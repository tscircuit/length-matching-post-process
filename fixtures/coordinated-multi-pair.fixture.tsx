import { DifferentialPairSolver } from "../lib"
import type {
  DifferentialPairConstraints,
  SimpleRouteJson,
  SimplifiedPcbTrace,
} from "../lib"

const buildMultiPairSrj = (): SimpleRouteJson => ({
  layerCount: 2,
  minTraceWidth: 0.15,
  obstacles: [
    {
      type: "rect",
      layers: ["top"],
      center: { x: 5, y: 2.8 },
      width: 1.5,
      height: 0.8,
      connectedTo: [],
    },
  ],
  bounds: { minX: -1, maxX: 13, minY: -5, maxY: 6 },
  connections: [
    {
      name: "pair1_p",
      pointsToConnect: [
        { x: 0, y: 1.2, layer: "top" },
        { x: 10, y: 1.2, layer: "top" },
      ],
    },
    {
      name: "pair1_n",
      pointsToConnect: [
        { x: 0, y: 0.4, layer: "top" },
        { x: 12, y: 0.4, layer: "top" },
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
        { x: 11.6, y: -2.2, layer: "top" },
      ],
    },
  ],
  traces: [
    {
      type: "pcb_trace",
      pcb_trace_id: "trace_pair1_p",
      connection_name: "pair1_p",
      route: [
        { route_type: "wire", x: 0, y: 1.2, width: 0.2, layer: "top" },
        { route_type: "wire", x: 10, y: 1.2, width: 0.2, layer: "top" },
      ],
    },
    {
      type: "pcb_trace",
      pcb_trace_id: "trace_pair1_n",
      connection_name: "pair1_n",
      route: [
        { route_type: "wire", x: 0, y: 0.4, width: 0.2, layer: "top" },
        { route_type: "wire", x: 12, y: 0.4, width: 0.2, layer: "top" },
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
        { route_type: "wire", x: 11.6, y: -2.2, width: 0.2, layer: "top" },
      ],
    },
  ],
})

const pairs: readonly DifferentialPairConstraints[] = [
  { connectionNames: ["pair1_p", "pair1_n"], lengthTolerance: 0.1 },
  { connectionNames: ["pair2_p", "pair2_n"], lengthTolerance: 0.1 },
]

const inputSrj = buildMultiPairSrj()
const solver = new DifferentialPairSolver(inputSrj, pairs)
solver.solve()
const debugState = solver.getDebugState()!
const outputSrj = solver.getOutput()

const scaleX = (x: number) => 40 + x * 28
const scaleY = (y: number) => 120 - y * 20

const CoordinatedMultiPairFixture = () => (
  <main
    style={{
      width: 520,
      padding: 20,
      color: "#0f172a",
      fontFamily: "system-ui, sans-serif",
    }}
  >
    <h1 style={{ margin: "0 0 6px", fontSize: 20 }}>
      Coordinated multi-pair length matching
    </h1>
    <ul style={{ margin: "0 0 12px", paddingLeft: 18, fontSize: 13 }}>
      {debugState.pairs.map((p) => (
        <li key={p.connectionNames.join(":")}>
          {p.connectionNames[0]} / {p.connectionNames[1]} — initial:{" "}
          {p.initialLengths[0].toFixed(2)} / {p.initialLengths[1].toFixed(2)} mm
          → final: {p.finalLengths[0].toFixed(2)} /{" "}
          {p.finalLengths[1].toFixed(2)} mm (tol {p.lengthTolerance} mm, skew{" "}
          {p.finalSkew.toFixed(3)} mm)
        </li>
      ))}
    </ul>
    <svg
      viewBox="0 0 440 240"
      role="img"
      aria-label="Coordinated two-pair length matching output"
    >
      <rect
        x="10"
        y="10"
        width="420"
        height="220"
        rx="8"
        fill="#f8fafc"
        stroke="#94a3b8"
      />
      {debugState.obstacles.map(
        (obs: SimpleRouteJson["obstacles"][number], idx: number) => (
          <rect
            key={idx}
            x={scaleX(obs.center.x - obs.width / 2)}
            y={scaleY(obs.center.y + obs.height / 2)}
            width={obs.width * 28}
            height={obs.height * 20}
            fill="#cbd5e1"
            stroke="#475569"
          />
        ),
      )}
      {(outputSrj.traces ?? []).map(
        (trace: SimplifiedPcbTrace, idx: number) => {
          const wirePoints = trace.route.filter(
            (
              r: SimplifiedPcbTrace["route"][number],
            ): r is Extract<
              SimplifiedPcbTrace["route"][number],
              { route_type: "wire" }
            > => r.route_type === "wire",
          )
          const colors = ["#dc2626", "#2563eb", "#059669", "#7c3aed"]
          return (
            <polyline
              key={trace.pcb_trace_id}
              points={wirePoints
                .map(
                  (pt: { x: number; y: number }) =>
                    `${scaleX(pt.x)},${scaleY(pt.y)}`,
                )
                .join(" ")}
              fill="none"
              stroke={colors[idx % colors.length]}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )
        },
      )}
    </svg>
  </main>
)

export default <CoordinatedMultiPairFixture />
