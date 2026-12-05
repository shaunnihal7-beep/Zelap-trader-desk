export function LineChart({ points, unit = "%" }: { points: { week: string; value: number }[]; unit?: string }) {
  const W = 560, H = 210, L = 44, R = 50, T = 16, B = 28;
  const max = 100;
  const x = (i: number) => L + (i / (points.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
      aria-label={`Share handled untouched, from ${points[0].value}${unit} to ${last.value}${unit}`}>
      {[0, 25, 50, 75, 100].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e9edf1" />
          <text x={L - 8} y={y(v) + 4} textAnchor="end">{v}{unit}</text>
        </g>
      ))}
      {points.map((p, i) => (i % 2 === 0 || i === points.length - 1) && (
        <text key={p.week} x={x(i)} y={H - 8} textAnchor="middle">{p.week}</text>
      ))}
      <path d={`${d} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill="#1d6aa1" opacity={0.08} />
      <path d={d} fill="none" stroke="#1d6aa1" strokeWidth={2.5} strokeLinejoin="round" />
      {points.map((p, i) => <circle key={p.week} cx={x(i)} cy={y(p.value)} r={i === points.length - 1 ? 5 : 2.5} fill="#1d6aa1" stroke="#fff" strokeWidth={1.5} />)}
      <text x={x(points.length - 1) + 10} y={y(last.value) + 4} style={{ fontSize: 13, fontWeight: 700, fill: "#14212b" }}>{last.value}{unit}</text>
    </svg>
  );
}

export function Bars({ rows }: { rows: { label: string; value: number; display: string }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.label}>
          <span>{r.label}</span>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <span className="v">{r.display}</span>
        </div>
      ))}
    </div>
  );
}
