const CX = 220;
const CY = 220;
const TABLE_RADIUS = 104;
const CHAIR_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

export function RoundtableDiagram({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 440 440"
      aria-hidden="true"
      focusable="false"
      className={`select-none ${className}`}
    >
      <style>{`
        @keyframes roundtable-trace {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .rt-perimeter-trace {
          transform-origin: ${CX}px ${CY}px;
          animation: roundtable-trace 26s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .rt-perimeter-trace {
            animation: none !important;
          }
        }
      `}</style>

      {/* Subtle architectural tabletop clearance ring */}
      <circle
        cx={CX}
        cy={CY}
        r={194}
        fill="none"
        stroke="#DCDAD4"
        strokeWidth={1}
        strokeDasharray="2 6"
      />

      {/* Eight stationary executive armchairs arranged evenly around the table */}
      {CHAIR_ANGLES.map((angle) => (
        <g key={angle} transform={`rotate(${angle} ${CX} ${CY})`}>
          {/* Curved backrest */}
          <rect x={198} y={50} width={44} height={7} rx={3.5} fill="#170430" />
          {/* Left & right armrests */}
          <rect
            x={195}
            y={64}
            width={4}
            height={22}
            rx={2}
            fill="#FAF9F6"
            stroke="#171717"
            strokeWidth={1.1}
          />
          <rect
            x={241}
            y={64}
            width={4}
            height={22}
            rx={2}
            fill="#FAF9F6"
            stroke="#171717"
            strokeWidth={1.1}
          />
          {/* Seat cushion */}
          <rect
            x={201}
            y={60}
            width={38}
            height={32}
            rx={6}
            fill="#FFFFFF"
            stroke="#171717"
            strokeWidth={1.35}
          />
        </g>
      ))}

      {/* Stationary circular conference tabletop */}
      <circle
        cx={CX}
        cy={CY}
        r={TABLE_RADIUS}
        fill="#FFFFFF"
        stroke="#171717"
        strokeWidth={1.5}
      />

      {/* Inner architectural inlay bevel */}
      <circle
        cx={CX}
        cy={CY}
        r={95}
        fill="none"
        stroke="#DCDAD4"
        strokeWidth={1}
      />

      {/* Briefing pads placed at each executive seat position inside the tabletop */}
      {CHAIR_ANGLES.map((angle) => (
        <g key={`pad-${angle}`} transform={`rotate(${angle} ${CX} ${CY})`}>
          <rect
            x={210}
            y={132}
            width={20}
            height={13}
            rx={1.5}
            fill="#FAF9F6"
            stroke="#B8B6AF"
            strokeWidth={1}
          />
        </g>
      ))}

      {/* Central governance nucleus / table centerpiece */}
      <circle
        cx={CX}
        cy={CY}
        r={28}
        fill="#FAF9F6"
        stroke="#B8B6AF"
        strokeWidth={1}
      />
      <circle
        cx={CX}
        cy={CY}
        r={14}
        fill="#FFFFFF"
        stroke="#170430"
        strokeWidth={1.1}
      />
      <circle cx={CX} cy={CY} r={4} fill="#8427E2" />

      {/* Purple perimeter arc travelling smoothly around the stationary tabletop rim */}
      <circle
        cx={CX}
        cy={CY}
        r={TABLE_RADIUS}
        fill="none"
        stroke="#8427E2"
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray="118 540"
        className="rt-perimeter-trace"
      />
    </svg>
  );
}
