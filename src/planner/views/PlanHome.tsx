import { useState } from "react";
import { AlarmClock, CheckCircle2, Mail, Send } from "lucide-react";
import { Topbar, useNav } from "../../App";
import { useDesk } from "../../store";
import { Drawer } from "../../components/Drawers";
import { day, eur0, num } from "../../engine/format";
import { usePlanner } from "../store";
import { sumWeeks } from "../engine";
import { adjustments } from "../data";
import { BUYER_AREA, BUYERS, BuyerSeg, KindBadge } from "../ui";
import type { Buyer, PlanAction } from "../types";

export const PLAN_RIGHT = "ERP export 06:00 · live containers and orders";

export function PlanHome() {
  const go = useNav();
  const desk = useDesk();
  const s = usePlanner();
  const [brief, setBrief] = useState(false);

  const acts = s.actions.filter((a) => s.buyer === "all" || a.buyer === s.buyer);
  const stockValue = s.plans.reduce((a, p) => a + p.value, 0);
  const excess = s.plans.filter((p) => p.health !== "season").reduce((a, p) => a + Math.max(0, p.item.onHand - p.reserved - sumWeeks(p.forecast, 0, 26)) * p.cost, 0);
  const scored = s.plans.filter((p) => p.accuracy !== null && p.naive !== null);
  const w = (f: (p: (typeof scored)[number]) => number) => scored.reduce((a, p) => a + f(p) * p.demand.slice(-13).reduce((x, y) => x + y, 0), 0);
  const acc = w((p) => p.accuracy!) / w(() => 1), naive = w((p) => p.naive!) / w(() => 1);
  const v = (f: (r: (typeof s.rows)[number]) => number) => s.rows.reduce((a, r) => a + f(r) * r.plan.cost, 0);
  const sold = v((r) => r.sold) / v((r) => r.bought), planned = v((r) => r.planPct * r.bought) / v((r) => r.bought);
  const atRisk = s.rows.reduce((a, r) => a + r.atRisk, 0);
  const helped = adjustments.filter((a) => a.withPct > a.withoutPct).length;

  return (
    <>
      <Topbar title="This week" sub="What to reorder, postpone, mark down or push, ranked in euros" right={PLAN_RIGHT} />
      <div className="page">
        <section className="panel" aria-label="Value ledger">
          <dl className="ledger">
            <div><dt>Cash freed or sales protected, December so far</dt><dd className="money-v">{eur0(s.caught)}</dd>
              <div className="delta">Postponed POs, early reorders, markdowns, pushes</div></div>
            <div><dt>Stock at landed cost</dt><dd>{eur0(stockValue)}</dd>
              <div className="delta">{eur0(excess)} of it is more than 26 weeks of cover</div></div>
            <div><dt>Forecast accuracy, last 13 weeks</dt><dd>{Math.round(acc * 100)}%</dd>
              <div className="delta"><b>+{Math.round((acc - naive) * 100)} pts</b> vs "same weeks last year" ({Math.round(naive * 100)}%)</div></div>
            <div><dt>Christmas range sold to retailers</dt><dd>{Math.round(sold * 100)}%<small>plan {Math.round(planned * 100)}%</small></dd>
              <div className="delta">{eur0(atRisk)} at risk at the end of the season</div></div>
          </dl>
        </section>

        {Object.entries(desk.delays).map(([id, dl]) => {
          const hit = s.risks.filter((r) => r.shipId === id);
          if (!hit.length) return null;
          const ship = desk.shipments.find((x) => x.id === id)!;
          return (
            <div key={id} className="result alert" role="status">
              <AlarmClock size={26} aria-hidden />
              <div>
                <h2>{ship.containerNo} is {dl.days} days late: {hit.length} product{hit.length > 1 ? "s" : ""} will run out</h2>
                <p>{hit.map((r) => s.plan(r.sku).item.name.split(",")[0]).join(", ")}: {num(hit.reduce((a, r) => a + r.extra, 0))} more units of new orders can't be served in the next 13 weeks ({eur0(hit.reduce((a, r) => a + r.eur, 0))}). Reorder points already use the new date; the sales desk has the customer messages drafted.</p>
              </div>
              <div className="end"><button className="btn primary" onClick={() => go({ name: "product", id: [...hit].sort((a, b) => b.eur - a.eur)[0].sku })}>See the worst hit</button></div>
            </div>
          );
        })}

        <section className="panel">
          <div className="panel-head"><h2>This week's actions</h2><span className="hint">Ranked by euros. One click approves; nothing leaves without it.</span>
            <BuyerSeg value={s.buyer} onChange={s.setBuyer} />
            <button className="btn sm" onClick={() => setBrief(true)}><Mail size={14} aria-hidden /> Monday brief</button></div>
          <div className="table-wrap" style={{ marginTop: 8 }}>
            <table className="actions">
              <thead><tr><th>Action</th><th>What and why</th><th className="r">Euros</th><th className="r" /></tr></thead>
              <tbody>
                {acts.map((a) => (
                  <tr key={a.id}>
                    <td><KindBadge k={a.kind} /><div className="small" style={{ marginTop: 6 }}>{a.buyer.split(" ")[0]}</div></td>
                    <td>
                      <button className="link act-title" onClick={() => a.sku && go({ name: "product", id: a.sku })} disabled={!a.sku}>{a.title}</button>
                      <div className="small act-detail">{a.detail}</div>
                    </td>
                    <td className="r num"><b className="money">{eur0(a.eur)}</b><div className="small">{a.eurLabel}</div>{a.cash && <div className="small">{a.cash}</div>}</td>
                    <td className="r"><button className={`btn sm ${a.kind === "reorder" || a.kind === "push" ? "primary" : ""}`} onClick={() => s.approve(a)}>{CTA[a.kind]}</button></td>
                  </tr>
                ))}
                {!acts.length && <tr><td colSpan={4} className="muted">Nothing to do for {s.buyer === "all" ? "anyone" : s.buyer} this week.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <div className="grid-2">
          <section className="panel">
            <div className="panel-head"><h2>Decisions</h2><span className="hint">Today&apos;s approvals first, each logged with a name</span></div>
            <div className="panel-body ex-list">
              {s.decided.map((d) => (
                <div key={d.id} className="ex">
                  <CheckCircle2 size={18} className="st-pass" aria-hidden />
                  <span><span className="ex-title">{d.title}</span><span className="ex-sub" style={{ display: "block" }}>{d.buyer} · {d.at}</span></span>
                  <span className="ex-eur" style={{ color: "var(--money)" }}>{eur0(d.eur)}</span>
                </div>
              ))}
              {s.ledger.map((l) => (
                <div key={l.what} className="ex">
                  <CheckCircle2 size={18} className="st-accepted" aria-hidden />
                  <span><span className="ex-title">{l.what}</span><span className="ex-sub" style={{ display: "block" }}>{l.buyer} · {day(l.date)} · demo history</span></span>
                  <span className="ex-eur" style={{ color: "var(--ink-2)" }}>{eur0(l.eur)}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Did the buyers' adjustments help?</h2><span className="hint">{helped} of {adjustments.length} improved the forecast · demo history</span></div>
            <div className="table-wrap" style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th>Adjustment</th><th className="r">With it</th><th className="r">Without</th></tr></thead>
                <tbody>
                  {adjustments.map((a) => (
                    <tr key={a.sku + a.on} className="click" onClick={() => go({ name: "product", id: a.sku })}>
                      <td><div className="strong">{a.pct > 0 ? "+" : ""}{a.pct}% · {s.plan(a.sku).item.name.split(",")[0]}</div><div className="small">{a.by}, {day(a.on)}: “{a.why}”</div></td>
                      <td className="r num"><span className={a.withPct > a.withoutPct ? "st-pass" : "st-fail"} style={{ fontWeight: 650 }}>{a.withPct}%</span></td>
                      <td className="r num">{a.withoutPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
      {brief && <BriefDrawer onClose={() => setBrief(false)} initial={s.buyer === "all" ? "Sanne Bakker" : s.buyer} />}
    </>
  );
}

const CTA: Record<PlanAction["kind"], string> = { reorder: "Approve PO", postpone: "Postpone", markdown: "Approve", clear: "Approve", push: "Send push list", fill: "Approve" };

export function briefText(b: Buyer, acts: PlanAction[]) {
  const top = acts.filter((a) => a.buyer === b).slice(0, 5);
  const first = b.split(" ")[0];
  const total = top.reduce((a, x) => a + x.eur, 0);
  return {
    to: `${b.toLowerCase().replace(" ", ".").replace(/ /g, "")}@koopman.example`,
    subject: top.length ? `Your week: ${top.length} action${top.length > 1 ? "s" : ""} worth ${eur0(total)}` : "Your week: nothing urgent",
    body: top.length
      ? `Good morning ${first},\n\nYour ${top.length === 1 ? "one action" : `${top.length} most valuable actions`} this week (${BUYER_AREA[b]}):\n\n${top.map((a, i) => `${i + 1}. ${a.title}\n   ${eur0(a.eur)} ${a.eurLabel}${a.cash ? ` · ${a.cash}` : ""}.\n   Why: ${a.detail}`).join("\n\n")}\n\nEverything else in your range is on plan. Each action is one click in the planner; nothing goes to a supplier or customer without your approval.\n\nTrade Desk planner`
      : `Good morning ${first},\n\nNothing in ${BUYER_AREA[b]} needs you this week: every item is above its reorder point and on plan.\n\nTrade Desk planner`,
    n: top.length, total,
  };
}

function BriefDrawer({ onClose, initial }: { onClose: () => void; initial: Buyer }) {
  const s = usePlanner();
  const [b, setB] = useState<Buyer>(initial);
  const m = briefText(b, s.actions);
  return (
    <Drawer title="Monday brief" onClose={onClose}
      foot={<><span className="muted" style={{ marginRight: "auto", fontSize: 12.5 }}>Goes out every Monday at 07:00</span>
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn primary" onClick={() => { s.sendBrief(b, m.n, m.total); onClose(); }}><Send size={15} /> Send to {b.split(" ")[0]} now</button></>}>
      <div className="seg" role="group" aria-label="Buyer">
        {BUYERS.map((x) => <button key={x} aria-pressed={b === x} onClick={() => setB(x)}>{x.split(" ")[0]}</button>)}
      </div>
      <div className="mail">
        <div className="mail-row"><span>To</span><span>{b} &lt;{m.to}&gt;</span></div>
        <div className="mail-row"><span>Subject</span><span>{m.subject}</span></div>
        <div className="mail-body">{m.body}</div>
      </div>
      <p className="muted" style={{ fontSize: 12.5 }}>Every sentence is built from the calculation behind the action, so the brief can't state a number the planner didn't compute.</p>
    </Drawer>
  );
}
