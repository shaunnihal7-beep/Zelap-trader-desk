import type { ActionKind, Buyer, Health, Plan } from "./types";
import { PROMISE_WEEKS, weekDate, weekOf } from "./engine";
import { HISTORY_START } from "./data";
import { day, num } from "../engine/format";

export const KIND: Record<ActionKind, { label: string; cls: string }> = {
  reorder: { label: "Reorder", cls: "b-sea" },
  postpone: { label: "Postpone PO", cls: "b-money" },
  markdown: { label: "Mark down", cls: "b-warn" },
  clear: { label: "Clear", cls: "b-warn" },
  push: { label: "Push", cls: "b-money" },
  fill: { label: "Fill", cls: "b-sea" },
};
export const KindBadge = ({ k }: { k: ActionKind }) => <span className={`badge ${KIND[k].cls}`}>{KIND[k].label}</span>;

const HEALTH: Record<Health, { label: string; cls: string }> = {
  healthy: { label: "Healthy", cls: "b-money" }, slow: { label: "Slow", cls: "b-warn" }, dead: { label: "Dead stock", cls: "b-fail" }, season: { label: "Seasonal", cls: "b-neutral" },
};
export const HealthBadge = ({ h }: { h: Health }) => <span className={`badge ${HEALTH[h].cls}`}>{HEALTH[h].label}</span>;

export const BUYERS: Buyer[] = ["Sanne Bakker", "Joris Visser", "Mila de Groot", "Thijs Mulder"];
export const BUYER_AREA: Record<Buyer, string> = { "Sanne Bakker": "Cooking", "Joris Visser": "Electronics", "Mila de Groot": "Christmas", "Thijs Mulder": "Garden & tools" };

export function BuyerSeg({ value, onChange }: { value: Buyer | "all"; onChange: (b: Buyer | "all") => void }) {
  return (
    <div className="seg end" role="group" aria-label="Buyer">
      <button aria-pressed={value === "all"} onClick={() => onChange("all")}>All buyers</button>
      {BUYERS.map((b) => <button key={b} aria-pressed={value === b} onClick={() => onChange(b)}>{b.split(" ")[0]}</button>)}
    </div>
  );
}

export function ReorderCell({ p }: { p: Plan }) {
  if (p.item.season === "christmas") return <span className="muted">Season buy</span>;
  if (p.orderBy === null) return <span className="muted">—</span>;
  if (p.orderBy === 0) return <span className="badge b-fail">Order now</span>;
  return <span className={`badge ${p.orderBy <= 1 ? "b-warn" : "b-neutral"}`}>By {day(weekDate(p.orderBy))}</span>;
}

const histDate = (t: number) => new Date(Date.parse(HISTORY_START + "T12:00:00Z") + t * 7 * 86_400_000).toISOString().slice(0, 10);
const MONTH = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { month: "short" });
const nice = (v: number) => { const m = 10 ** Math.floor(Math.log10(Math.max(v, 1))); return Math.ceil(v / m / (v / m > 5 ? 2 : 1)) * m * (v / m > 5 ? 2 : 1); };

// Last 52 weeks of demand (sales + asked for while sold out) and the next 26 weeks of forecast with an 80% band.
export function DemandChart({ p }: { p: Plan }) {
  const W = 1000, H = 230, L = 52, R = 14, T = 14, B = 26;
  const it = p.item;
  const hist = Array.from({ length: 52 }, (_, i) => { const t = 52 + i; return { t, sold: it.history[t] - (it.bulk[t] ?? 0), lost: it.stockout.includes(t) ? it.lost[t] ?? 0 : 0, bulk: it.bulk[t] ?? 0 }; });
  const f = p.forecast.slice(0, 26);
  const band = 1.28 * p.sigma;
  const max = nice(Math.max(...hist.map((h) => h.sold + h.lost), ...f.map((x) => x + band), 1));
  const n = 78, bw = (W - L - R) / n;
  const x = (i: number) => L + i * bw;
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const fx = (k: number) => x(52 + k) + bw / 2;
  const line = f.map((v, k) => `${k ? "L" : "M"}${fx(k)},${y(v)}`).join(" ");
  const area = `${f.map((v, k) => `${k ? "L" : "M"}${fx(k)},${y(v + band)}`).join(" ")} ${[...f].reverse().map((v, j) => `L${fx(25 - j)},${y(Math.max(0, v - band))}`).join(" ")} Z`;
  const months = Array.from({ length: n }, (_, i) => (i < 52 ? histDate(52 + i) : weekDate(i - 52))).map((d, i, a) => (i && MONTH(d) !== MONTH(a[i - 1]) ? { i, m: MONTH(d) } : null)).filter(Boolean) as { i: number; m: string }[];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Weekly demand for ${it.name}: last year and the forecast for the next 26 weeks`}>
      {[0, 0.5, 1].map((r) => <g key={r}><line x1={L} x2={W - R} y1={y(max * r)} y2={y(max * r)} stroke="#e9edf1" /><text x={L - 8} y={y(max * r) + 4} textAnchor="end">{num(max * r)}</text></g>)}
      {hist.map((h, i) => (
        <g key={h.t}>
          <rect x={x(i) + 1} y={y(h.sold)} width={bw - 2} height={y(0) - y(h.sold)} fill="#9fb7c9" />
          {h.lost > 0 && <rect x={x(i) + 1} y={y(h.sold + h.lost)} width={bw - 2} height={y(0) - y(h.lost)} fill="#e0a44a" />}
        </g>
      ))}
      <path d={area} fill="#1d6aa1" opacity={0.12} />
      <path d={line} fill="none" stroke="#1d6aa1" strokeWidth={2.5} strokeLinejoin="round" />
      <line x1={x(52)} x2={x(52)} y1={T} y2={H - B} stroke="#5f6e7b" strokeDasharray="3 3" />
      <text x={x(52) + 6} y={T + 10} style={{ fontWeight: 600 }}>This week</text>
      {months.map((m) => <text key={m.i} x={x(m.i)} y={H - 8}>{m.m}</text>)}
    </svg>
  );
}

// Free to promise for the next 26 weeks: what new orders can still get, with containers and POs landing.
export function StockChart({ p }: { p: Plan }) {
  const W = 1000, H = 200, L = 64, R = 14, T = 22, B = 26;
  const v = p.free.slice(0, 26);
  const hi = nice(Math.max(...v, p.safety, 1)), lo = Math.min(0, ...v);
  const x = (k: number) => L + (k / 25) * (W - L - R);
  const y = (val: number) => T + ((hi - val) / (hi - lo || 1)) * (H - T - B);
  const d = v.map((val, k) => `${k ? "L" : "M"}${x(k)},${y(val)}`).join(" ");
  const arr = p.arrivals.map((a) => ({ a, k: weekOf(a.ready) - PROMISE_WEEKS })).filter((z) => z.k >= -PROMISE_WEEKS && z.k < 26);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Free to promise for ${p.item.name} over the next 26 weeks`}>
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#5f6e7b" />
      <text x={L - 8} y={y(0) + 4} textAnchor="end">0</text>
      <text x={L - 8} y={y(hi) + 4} textAnchor="end">{num(hi)}</text>
      {p.safety > 0 && <><line x1={L} x2={W - R} y1={y(p.safety)} y2={y(p.safety)} stroke="#975400" strokeDasharray="4 4" /><text x={W - R} y={y(p.safety) - 5} textAnchor="end" style={{ fill: "#975400" }}>Safety stock {num(p.safety)}</text></>}
      {v.some((val) => val < 0) && <path d={`${d} L${x(25)},${y(0)} L${x(0)},${y(0)} Z`} fill="#b3261e" opacity={0.08} />}
      <path d={d} fill="none" stroke="#1d6aa1" strokeWidth={2.5} strokeLinejoin="round" />
      {v.map((val, k) => val < 0 && <circle key={k} cx={x(k)} cy={y(val)} r={3.5} fill="#b3261e" />)}
      {arr.map(({ a, k }, j) => {
        const kx = x(Math.max(0, k));
        return <g key={a.id}><line x1={kx} x2={kx} y1={T - 4} y2={H - B} stroke={a.risk?.length ? "#975400" : "#0b7352"} strokeWidth={1.5} strokeDasharray="2 3" />
          <text x={kx + 5} y={T + 6 + 14 * j} style={{ fill: a.risk?.length ? "#975400" : "#0b7352", fontWeight: 600 }}>+{num(a.qty)} {a.po ? "PO" : "container"}, lands {day(a.ready)}</text></g>;
      })}
      {p.short.slice(0, 26).map((sh, k) => sh > 0 && <circle key={`s${k}`} cx={x(k)} cy={y(Math.min(0, v[k]))} r={4} fill="#b3261e" />)}
      {v.some((_, k) => p.short[k] > 0) && <text x={x(p.short.findIndex((sh) => sh > 0)) + 7} y={y(0) - 8} style={{ fill: "#b3261e", fontWeight: 600 }}>Can't serve new orders</text>}
      {[0, 4, 8, 13, 17, 21, 25].map((k) => <text key={k} x={x(k)} y={H - 8} textAnchor={k === 25 ? "end" : "middle"}>{day(weekDate(k))}</text>)}
    </svg>
  );
}

export function SeasonChart({ curve }: { curve: { week: string; plan: number; actual: number; projected: boolean }[] }) {
  const W = 1000, H = 250, L = 44, R = 70, T = 14, B = 26;
  const x = (i: number) => L + (i / (curve.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v) * (H - T - B);
  const path = (pts: [number, number][]) => pts.map(([i, v], j) => `${j ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  const now = curve.findIndex((c) => c.projected);
  const last = curve.at(-1)!;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Christmas sell-through: ${Math.round(last.actual * 100)}% projected against ${Math.round(last.plan * 100)}% planned`}>
      {[0, 0.25, 0.5, 0.75, 1].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e9edf1" /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v * 100}%</text></g>)}
      <path d={path(curve.map((c, i) => [i, c.plan]))} fill="none" stroke="#9fb7c9" strokeWidth={2.5} strokeDasharray="6 5" />
      <path d={path(curve.slice(0, now).map((c, i) => [i, c.actual]))} fill="none" stroke="#1d6aa1" strokeWidth={3} />
      <path d={path(curve.slice(now - 1).map((c, j) => [now - 1 + j, c.actual]))} fill="none" stroke="#1d6aa1" strokeWidth={3} strokeDasharray="3 4" />
      <line x1={x(now - 1)} x2={x(now - 1)} y1={T} y2={H - B} stroke="#5f6e7b" strokeDasharray="3 3" />
      <text x={x(curve.length - 1) + 8} y={y(last.plan) + 4} style={{ fontWeight: 700, fill: "#5f6e7b" }}>Plan {Math.round(last.plan * 100)}%</text>
      <text x={x(curve.length - 1) + 8} y={y(last.actual) + 4} style={{ fontWeight: 700, fill: "#1d6aa1" }}>{Math.round(last.actual * 100)}%</text>
      {curve.map((c, i) => i % 4 === 0 && <text key={c.week} x={x(i)} y={H - 8} textAnchor="middle">{day(c.week)}</text>)}
    </svg>
  );
}
