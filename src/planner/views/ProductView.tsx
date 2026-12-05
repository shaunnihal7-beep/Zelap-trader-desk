import { useState } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";
import { Topbar, useNav } from "../../App";
import { useSales } from "../../sales/store";
import { config } from "../../config";
import { supplierById } from "../../data/suppliers";
import { day, eur, eur0, num } from "../../engine/format";
import { usePlanner } from "../store";
import { addDays, markdownOptions, projectStock, sumWeeks, weekDate } from "../engine";
import { adjustments, planItem } from "../data";
import { DemandChart, ReorderCell, StockChart } from "../ui";
import type { Plan } from "../types";
import { PLAN_RIGHT } from "./PlanHome";

const P = config.planner;

export function ProductView({ id }: { id: string }) {
  const go = useNav();
  const s = usePlanner();
  const sales = useSales();
  const p = s.plan(id);
  const it = p.item;
  const [q, setQ] = useState<number | null>(null);
  const season = it.season === "christmas";
  const f4 = sumWeeks(p.forecast, 0, 4) / 4;
  const sup = supplierById(it.supplierId);

  // Asked for today in the sales inbox while sold out (live from Tool 2).
  const askedToday = sales.items.flatMap((i) => (i.draft?.lines ?? []).filter((l) => (l.substituteFor ?? (l.short ? l.sku : null)) === it.sku).map((l) => ({ c: i.c.short, qty: l.qty })));

  const answers = questions(p);
  return (
    <>
      <Topbar title={it.name} sub={`${it.sku} · ${it.group} · ${it.buyer} · ${sup.short}`} right={PLAN_RIGHT} />
      <div className="page">
        <button className="link back" onClick={() => go({ name: "products" })}><ArrowLeft size={15} aria-hidden /> All products</button>
        <section className="panel">
          <dl className="ledger">
            <div><dt>Free now</dt><dd>{num(Math.max(0, it.onHand - p.reserved))}</dd><div className="delta">{num(it.onHand)} in stock · {num(p.reserved)} on open orders</div></div>
            <div><dt>Forecast, next 4 weeks</dt><dd>{num(Math.round(f4))}<small>a week</small></dd><div className="delta">{p.accuracy !== null ? <>Last 13 weeks <b>{Math.round(p.accuracy * 100)}%</b> accurate{p.naive !== null && <> · last year's pattern {Math.round(p.naive * 100)}%</>}</> : "No sales to measure yet"}</div></div>
            <div><dt>Lead time from {sup.short}</dt><dd>{p.leadWeeks}<small>weeks</small></dd><div className="delta">{p.leadParts.production} production + {p.leadParts.sailing} sailing (live) + {p.leadParts.port} port to DC</div></div>
            <div><dt>Reorder</dt><dd style={{ fontSize: 18, marginTop: 8 }}><ReorderCell p={p} /></dd><div className="delta">{season ? "Bought once a season: see the season tracker" : p.orderBy === null ? "Not within 26 weeks" : `${num(p.reorderQty)} units, ${num(p.reorderQty / it.perCtn)} cartons`}</div></div>
          </dl>
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Demand and forecast</h2><span className="hint">Per week. Seasonal pattern from two years of sales × the level of the last 13 weeks{p.adjPct ? `, ${p.adjPct > 0 ? "+" : ""}${p.adjPct}% by you` : ""}</span></div>
          <div className="panel-body"><DemandChart p={p} /></div>
          <div className="legend"><span><i style={{ background: "#9fb7c9", borderRadius: 2 }} /> Sold</span><span><i style={{ background: "#e0a44a", borderRadius: 2 }} /> Asked for while sold out</span><span><i style={{ background: "#1d6aa1" }} /> Forecast, with an 80% range</span></div>
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Free to promise, next 26 weeks</h2><span className="hint">Stock + what lands within {3} weeks − open orders − forecast. Below zero, new orders wait or are lost.</span></div>
          <div className="panel-body"><StockChart p={p} /></div>
        </section>

        <div className="grid-2">
          <section className="panel">
            <div className="panel-head"><h2>Why this number</h2><span className="hint">Explained from the calculation; nothing here is generated</span></div>
            <div className="panel-body">
              <div className="examples" style={{ marginTop: 0, marginBottom: 12 }}>
                {answers.map((a, i) => <button key={a.q} aria-pressed={q === i} onClick={() => setQ(q === i ? null : i)}><Sparkles size={12} aria-hidden /> {a.q}</button>)}
              </div>
              {q !== null && <div className="answer" role="status">{answers[q].a}</div>}
              <ol className="steps">
                <li><b>Forecast.</b> {it.lookalike ? `New this season: the seasonal pattern is borrowed from its look-alike, ${planItem(it.lookalike).name}; the level comes from its own ${104 - (it.launched ?? 0)} weeks.` : "Seasonal pattern from two years of sales, times the level of the last 13 weeks."} About {num(Math.round(f4))} a week for the next month.</li>
                <li><b>Proof.</b> {p.accuracy !== null ? `The same method, run 13 weeks ago, was ${Math.round(p.accuracy * 100)}% accurate${p.naive !== null ? `; copying last year's weeks would have been ${Math.round(p.naive * 100)}%` : ""}.` : "Nothing sold in the last 13 weeks, so there is nothing to measure."}</li>
                <li><b>Lead time.</b> {p.leadParts.production} weeks production at {sup.short} + {p.leadParts.sailing} weeks sailing, the average of their containers in the inbound desk with live ETAs, + {p.leadParts.port} week port to DC = {p.leadWeeks} weeks.</li>
                <li><b>Safety stock.</b> {P.serviceZ[p.cls]} (class {p.cls}, {p.cls === "A" ? 98 : p.cls === "B" ? 95 : 90}% of weeks without a stock-out) × {num(Math.round(p.sigma))} weekly forecast error × √{p.leadWeeks} = {num(p.safety)} units.</li>
                <li><b>Position.</b> {num(it.onHand)} in stock{p.arrivals.map((a) => ` + ${num(a.qty)} ${a.po ? `on PO ${a.id}` : `on ${a.label.split(" · ")[0]}`}`).join("")} − {num(p.reserved)} on open customer orders = {num(p.position)}.</li>
                <li><b>Decision.</b> {decision(p)}</li>
              </ol>
            </div>
          </section>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <section className="panel">
              <div className="panel-head"><h2>Coming in</h2><span className="hint">From the inbound desk and open POs</span></div>
              <div className="table-wrap" style={{ marginTop: 8 }}>
                <table>
                  <thead><tr><th>Container or PO</th><th className="r">Units</th><th className="r">Free at DC</th></tr></thead>
                  <tbody>
                    {p.arrivals.map((a) => (
                      <tr key={a.id}><td><div className="strong">{a.label}</div>{a.risk?.length ? <div className="small" style={{ color: "var(--warn)" }}>Inbound desk: {a.risk.join("; ")}</div> : <div className="small">{a.po ? "Placed, not shipped yet" : "At sea, documents checked"}</div>}</td>
                        <td className="r num">{num(a.qty)}</td><td className="r num">{day(a.ready)}</td></tr>
                    ))}
                    {!p.arrivals.length && <tr><td colSpan={3} className="muted">Nothing on order.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head"><h2>Your adjustment</h2><span className="hint">You stay in charge; we track whether it helps</span></div>
              <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="seg" role="group" aria-label="Adjust the forecast">
                  {[-20, -10, 0, 10, 20].map((v) => <button key={v} aria-pressed={p.adjPct === v} onClick={() => s.setAdj(it.sku, v)}>{v > 0 ? "+" : ""}{v}%</button>)}
                </div>
                {adjustments.filter((a) => a.sku === it.sku).map((a) => (
                  <div key={a.on} className={`rhythm-note ${a.withPct > a.withoutPct ? "" : "late"}`}>
                    <b>{a.pct > 0 ? "+" : ""}{a.pct}% by {a.by}, {day(a.on)}.</b> “{a.why}” With it {a.withPct}% accurate, without it {a.withoutPct}%: it {a.withPct > a.withoutPct ? "helped" : "hurt"}.
                  </div>
                ))}
              </div>
            </section>

            <section className="panel">
              <div className="panel-head"><h2>Demand cleaning</h2><span className="hint">So the forecast learns demand, not stock-outs</span></div>
              <div className="panel-body" style={{ fontSize: 13, display: "flex", flexDirection: "column", gap: 8 }}>
                {it.stockout.length > 0 && <p>Sold out for {it.stockout.length} weeks since {day(addDays("2024-12-02", it.stockout[0] * 7))}. Customers still asked for {num(Object.values(it.lost).reduce((a, x) => a + x, 0))} units in the sales inbox; that counts as demand.</p>}
                {askedToday.map((x) => <p key={x.c}><b>Today:</b> {x.c} asked for {num(x.qty)} in the sales inbox while it is sold out. Added to this week's demand.</p>)}
                {Object.entries(it.bulk).map(([t, u]) => <p key={t}>One-off bulk order of {num(u)} in the week of {day(addDays("2024-12-02", +t * 7))}, left out of the forecast.</p>)}
                {!it.stockout.length && !askedToday.length && !Object.keys(it.bulk).length && <p className="muted">No stock-outs or one-off orders in the last two years.</p>}
              </div>
            </section>

            {(p.health === "slow" || p.health === "dead") && <MarkdownPanel p={p} />}
          </div>
        </div>
      </div>
    </>
  );
}

function decision(p: Plan) {
  const it = p.item;
  if (it.season === "christmas") return "A seasonal item is bought once, before the season. What's left is handled in the season tracker.";
  if (p.level === 0) return "No demand left: no reorder. See the markdown options.";
  if (p.orderBy === null) return `The position stays above the reorder point for the next 26 weeks. No order needed.`;
  const when = p.orderBy === 0 ? "now" : `by ${day(weekDate(p.orderBy))}`;
  return `Reorder point ${num(p.rop)} (demand over the lead time + safety stock). Order ${num(p.reorderQty)} ${when}: it covers the lead time + ${P.coverWeeks} weeks, rounded up to full cartons of ${it.perCtn}${p.reorderQty === it.moq ? ` and the supplier minimum of ${num(it.moq)}` : ""}.`;
}

// Answers built from the numbers, including one that reruns the projection.
function questions(p: Plan): { q: string; a: string }[] {
  const it = p.item, out: { q: string; a: string }[] = [];
  if (p.orderBy !== null && p.reorderQty) {
    const cover = sumWeeks(p.forecast, p.orderBy, p.leadWeeks + P.coverWeeks);
    out.push({ q: "Why order this much?", a: `From the order date it has to last ${p.leadWeeks} weeks of lead time + ${P.coverWeeks} weeks: ${num(Math.round(cover))} units of forecast demand, plus ${num(p.safety)} safety stock. You already have ${num(Math.round(p.position - sumWeeks(p.forecast, 0, p.orderBy)))} by then. The rest, rounded up to cartons of ${it.perCtn}, is ${num(p.reorderQty)}.` });
    const lands = addDays(weekDate(p.orderBy), Math.round(p.leadWeeks * 7));
    const later = projectStock(it.onHand, p.reserved, [...p.arrivals, { id: "x", label: "x", qty: p.reorderQty, ready: addDays(lands, 14) }], p.forecast, 26);
    const now = projectStock(it.onHand, p.reserved, [...p.arrivals, { id: "x", label: "x", qty: p.reorderQty, ready: lands }], p.forecast, 26);
    const lost = later.short.reduce((a, x) => a + x, 0) - now.short.reduce((a, x) => a + x, 0);
    out.push({ q: "What if I wait two weeks?", a: `Ordered on time it is free at the DC around ${day(lands)}. Two weeks later, ${lost > 0 ? `${num(Math.round(lost))} units of orders (${eur0(lost * p.price)}) would go unserved.` : "nothing would run short, because the safety stock absorbs it; the risk only grows from there."}` });
  }
  const box = p.arrivals.find((a) => !a.po);
  if (box) {
    const late = projectStock(it.onHand, p.reserved, p.arrivals.map((a) => (a.id === box.id ? { ...a, ready: addDays(a.ready, 21) } : a)), p.forecast, 26);
    const extra = late.short.slice(0, 13).reduce((a, x) => a + x, 0) - p.shortUnits13;
    out.push({ q: `What if ${box.label.split(" · ")[0]} is 3 weeks late?`, a: extra > 0 ? `${num(Math.round(extra))} more units of new orders can't be served in the next 13 weeks: ${eur0(extra * p.price)}. ${p.orderBy !== null ? "The reorder date would move earlier too, because the supplier's sailing time goes up." : ""}` : "Nothing runs short: there is enough stock and other supply to cover three weeks." });
  }
  if (!out.length) out.push({ q: "Why no action?", a: decision(p) });
  return out;
}

function MarkdownPanel({ p }: { p: Plan }) {
  const units = Math.max(0, p.item.onHand - p.reserved);
  const opts = markdownOptions(units, p.forecast, p.price, p.cost);
  const best = [...opts].sort((a, b) => b.net - a.net)[0];
  return (
    <section className="panel">
      <div className="panel-head"><h2>What to do with {num(units)} units</h2><span className="hint">Next 26 weeks, after holding cost; unsold stock at a stock buyer's price</span></div>
      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table>
          <thead><tr><th>Option</th><th className="r">Sold</th><th className="r">Holding</th><th className="r">Net</th></tr></thead>
          <tbody>{opts.map((o) => (
            <tr key={o.key} className={o.key === best.key ? "on" : ""}><td>{o.label}{o.key === best.key && <b style={{ color: "var(--money)" }}> · best</b>}</td><td className="r num">{num(o.sold)}</td><td className="r num">{eur0(o.holding)}</td><td className="r num strong">{eur0(o.net)}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: 12, padding: "10px 20px 14px" }}>Landed cost {eur(p.cost)}, selling price {eur(p.price)}. Price response to a markdown is an assumption until the pilot measures it on Koopman's own markdowns.</p>
    </section>
  );
}
