// Signature element: each shipment drawn as its voyage, with the moment a problem was caught.
import type { CheckResult, Shipment } from "../types";
import { config } from "../config";
import { daysBetween, docOf } from "../engine/checks";
import { day } from "../engine/format";

const X0 = 40, PORT = 800, DC = 960;

function seaX(s: Shipment, iso: string) {
  const f = Math.min(1, Math.max(0, daysBetween(s.etd, iso) / Math.max(1, daysBetween(s.etd, s.eta))));
  return X0 + f * (PORT - X0);
}

export function Voyage({ s, checks }: { s: Shipment; checks: CheckResult[] }) {
  const today = config.today;
  const gr = docOf(s, "GOODS_RECEIPT");
  const arrived = today >= s.eta;
  const vesselX = gr ? DC : arrived ? PORT : seaX(s, today);
  const fails = checks.filter((c) => c.status === "fail" && c.foundOn);
  const found = fails.map((c) => c.foundOn!).sort()[0];
  const foundX = found ? (found > s.eta ? DC - 40 : seaX(s, found)) : null;
  const daysAhead = found ? daysBetween(found, s.eta) : 0;
  const docs = s.docs.filter((d) => d.type !== "PO" && d.type !== "GOODS_RECEIPT");
  const docDays = [...new Set(docs.map((d) => d.received))];

  return (
    <svg viewBox="0 0 1000 132" role="img" aria-label={`Voyage from ${s.originPort} to ${config.port}, ETA ${day(s.eta)}`}>
      {/* sea leg travelled / to go */}
      <line x1={X0} y1={70} x2={PORT} y2={70} stroke="#c9dceb" strokeWidth={4} strokeLinecap="round" />
      <line x1={X0} y1={70} x2={Math.min(vesselX, PORT)} y2={70} stroke="#1d6aa1" strokeWidth={4} strokeLinecap="round" />
      {/* inland leg */}
      <line x1={PORT} y1={70} x2={DC} y2={70} stroke={gr ? "#1d6aa1" : "#d7dee4"} strokeWidth={4} strokeDasharray="2 7" strokeLinecap="round" />

      {[[X0, s.originPort, `Departed ${day(s.etd)}`], [PORT, config.port, `ETA ${day(s.eta)}`], [DC, config.warehouse, gr ? `Received ${day(gr.received)}` : "Goods receipt"]].map(([x, name, sub]) => (
        <g key={String(name)}>
          <circle cx={Number(x)} cy={70} r={7} fill="#fff" stroke="#14212b" strokeWidth={2} />
          <text x={Number(x)} y={100} textAnchor={x === X0 ? "start" : x === DC ? "end" : "middle"} fontSize={13} fontWeight={600} fill="#14212b">{name}</text>
          <text x={Number(x)} y={117} textAnchor={x === X0 ? "start" : x === DC ? "end" : "middle"} fontSize={12} fill="#5f6e7b">{sub}</text>
        </g>
      ))}

      {/* documents arriving */}
      {docDays.map((d) => (
        <g key={d}>
          <line x1={seaX(s, d)} y1={58} x2={seaX(s, d)} y2={64} stroke="#1d6aa1" strokeWidth={2} />
          <text x={seaX(s, d)} y={50} textAnchor="middle" fontSize={11.5} fill="#44535f">
            {docs.filter((x) => x.received === d).length} docs · {day(d)}
          </text>
        </g>
      ))}

      {/* vessel */}
      <g transform={`translate(${vesselX},70)`}>
        <circle r={13} fill="#14212b" />
        <path d="M-7 1 L7 1 L4.5 6 L-4.5 6 Z M-1 -7 L-1 1 M-1 -7 L5 -1 L-1 -1" stroke="#fff" strokeWidth={1.6} fill="none" strokeLinejoin="round" />
      </g>
      {!gr && !arrived && <text x={vesselX} y={26} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="#14212b">Today · {s.vessel}</text>}

      {foundX !== null && (
        <g>
          <circle cx={foundX} cy={70} r={6} fill="#b3261e" stroke="#fff" strokeWidth={2} />
          <text x={Math.max(foundX, 180)} y={14} textAnchor="middle" fontSize={12} fontWeight={700} fill="#b3261e">
            {daysAhead > 0 ? `${fails.length} problem${fails.length > 1 ? "s" : ""} found ${daysAhead} days before arrival` : `${fails.length} problem${fails.length > 1 ? "s" : ""} found at goods receipt`}
          </text>
          <line x1={foundX} y1={20} x2={foundX} y2={36} stroke="#b3261e" strokeWidth={1.2} strokeDasharray="3 3" />
        </g>
      )}
    </svg>
  );
}

export function MiniVoyage({ s, problem }: { s: Shipment; problem: boolean }) {
  const today = config.today;
  const gr = docOf(s, "GOODS_RECEIPT");
  const f = gr || today >= s.eta ? 1 : Math.max(0, daysBetween(s.etd, today) / Math.max(1, daysBetween(s.etd, s.eta)));
  const x = 4 + f * 112;
  return (
    <svg width="120" height="16" viewBox="0 0 120 16" aria-hidden>
      <line x1={4} y1={8} x2={116} y2={8} stroke="#d5e2ec" strokeWidth={3} strokeLinecap="round" />
      <line x1={4} y1={8} x2={x} y2={8} stroke="#1d6aa1" strokeWidth={3} strokeLinecap="round" />
      <circle cx={x} cy={8} r={4.5} fill={problem ? "#b3261e" : "#14212b"} stroke="#fff" strokeWidth={1.5} />
    </svg>
  );
}

