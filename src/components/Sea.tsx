// The inbound sea: every open container placed by days until it reaches port.
import { Ship } from "lucide-react";
import { useDesk } from "../store";
import { config } from "../config";
import { daysBetween, docOf } from "../engine/checks";
import { eur0 } from "../engine/format";
import { atStake } from "./ui";

const HORIZON = 42; // days shown
const SEA_W = 82; // % of width that is sea; the rest is port

export function Sea({ onOpen }: { onOpen: (id: string) => void }) {
  const { shipments, checks, status } = useDesk();
  const open = shipments.filter((s) => !s.booked);
  const placed = open
    .map((s) => {
      const days = daysBetween(config.today, s.eta);
      const inPort = !!docOf(s, "GOODS_RECEIPT") || days <= 0;
      const x = inPort ? SEA_W + (100 - SEA_W) / 2 : SEA_W - (Math.min(days, HORIZON) / HORIZON) * (SEA_W - 6);
      return { s, x, days, inPort };
    })
    .sort((a, b) => a.x - b.x);

  // Stack markers into lanes so labels never overlap.
  const lanes: number[] = [];
  const withLane = placed.map((p) => {
    let lane = lanes.findIndex((end) => p.x - end > 15);
    if (lane === -1) { lanes.push(p.x); lane = lanes.length - 1; } else lanes[lane] = p.x;
    return { ...p, lane };
  });

  const ticks = [42, 35, 28, 21, 14, 7, 0];
  return (
    <>
      <div className="sea-scroll"><div className="sea">
        <div className="sea-grid">
          {ticks.map((d) => <span key={d} style={{ left: `${SEA_W - (d / HORIZON) * (SEA_W - 6)}%` }} />)}
        </div>
        {withLane.map(({ s, x, lane, days, inPort }) => {
          const st = status.get(s.id)!;
          const cs = checks.get(s.id)!;
          const tone = st === "needs-attention" ? "fail" : st === "docs-missing" ? "warn" : st === "matched" ? "done" : "ok";
          const money = atStake(cs);
          return (
            <button key={s.id} className={`ship ${tone}`} style={{ left: `${x}%`, top: 30 + lane * 38 }} onClick={() => onOpen(s.id)}
              title={`${s.poNumber} · ${s.containerNo} · ${inPort ? "in port" : `${days} days to ${config.port}`}`}>
              <span className="ico"><Ship size={12} strokeWidth={2.4} aria-hidden /></span>
              {s.poNumber.slice(-5)}
              {money > 0 && <span className="eur num">{eur0(money)}</span>}
            </button>
          );
        })}
        <div className="sea-axis">
          {ticks.map((d) => (
            <span key={d} style={{ left: `${SEA_W - (d / HORIZON) * (SEA_W - 6)}%` }}>{d === 0 ? "Arriving" : `${d} days`}</span>
          ))}
          <span style={{ left: `${SEA_W + (100 - SEA_W) / 2}%` }}>In port</span>
        </div>
      </div></div>
      <div className="legend">
        <span><i style={{ background: "var(--fail)" }} /> Problem found</span>
        <span><i style={{ background: "var(--warn)" }} /> Documents missing</span>
        <span><i style={{ background: "var(--sea)" }} /> Checked and clear</span>
        <span><i style={{ background: "var(--money)" }} /> Matched, ready to book</span>
        <span className="muted" style={{ marginLeft: "auto" }}>Click a container to open its file</span>
      </div>
    </>
  );
}
