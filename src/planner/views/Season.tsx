import { Topbar, useNav } from "../../App";
import { config } from "../../config";
import { day, eur0, num } from "../../engine/format";
import { usePlanner } from "../store";
import { seasonCurve } from "../engine";
import { COUNTRY_NAME } from "../data";
import { SeasonChart } from "../ui";
import { PLAN_RIGHT } from "./PlanHome";

export function Season() {
  const go = useNav();
  const s = usePlanner();
  const rows = [...s.rows].sort((a, b) => b.atRisk - a.atRisk);
  const curve = seasonCurve(s.rows);
  const v = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r) * r.plan.cost, 0);
  const bought = v((r) => r.bought);
  const sold = v((r) => r.sold) / bought, planned = v((r) => r.planPct * r.bought) / bought, proj = v((r) => r.projected) / bought;
  const atRisk = rows.reduce((a, r) => a + r.atRisk, 0);
  const gap = curve.find((c) => !c.projected && c.plan - c.actual >= 0.05);
  const pushes = s.actions.filter((a) => a.kind === "push");
  const late = rows.flatMap((r) => r.late.map((l) => ({ ...l, r })));
  const carry = atRisk * config.planner.holdingPct * (11 / 12), clearLoss = atRisk * (1 - config.planner.clearancePct);

  return (
    <>
      <Topbar title="Season tracker" sub={`Christmas ${config.today.slice(0, 4)}: sold to retailers against plan, projected to the last delivery date, ${day(`${config.today.slice(0, 4)}-${config.sales.christmasCutoff}`)}`} right={PLAN_RIGHT} />
      <div className="page">
        <section className="panel">
          <dl className="ledger">
            <div><dt>Sold so far</dt><dd>{Math.round(sold * 100)}%<small>of the buy, at cost</small></dd><div className="delta">{eur0(v((r) => r.sold))} of {eur0(bought)}</div></div>
            <div><dt>Planned by now</dt><dd>{Math.round(planned * 100)}%</dd><div className="delta">Last season's sell-in curve, to {config.planner.seasonPlanPct * 100}% by the end</div></div>
            <div><dt>Projected by {day(`${config.today.slice(0, 4)}-${config.sales.christmasCutoff}`)}</dt><dd>{Math.round(proj * 100)}%</dd><div className="delta">{Math.round((config.planner.seasonPlanPct - proj) * 100)} points short of plan</div></div>
            <div><dt>Left over, value at risk</dt><dd style={{ color: "var(--fail)" }}>{eur0(atRisk)}</dd><div className="delta">Carry to next year ≈ {eur0(carry)} holding · clear ≈ {eur0(clearLoss)} loss</div></div>
          </dl>
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Sell-in against plan, whole range</h2>
            <span className="hint">{gap ? `The gap passed 5 points in the week of ${day(gap.week)}. That was the moment to push or cancel the top-up orders.` : "On plan."}</span></div>
          <div className="panel-body"><SeasonChart curve={curve} /></div>
          <div className="legend"><span><i style={{ background: "#9fb7c9" }} /> Plan</span><span><i style={{ background: "#1d6aa1" }} /> Sold, then projected (dotted)</span></div>
        </section>

        {pushes.length > 0 && (
          <section className="panel">
            <div className="panel-head"><h2>Sell it where it sells</h2><span className="hint">One DC serves every country, so we move the sales push, not the pallets</span></div>
            <div className="panel-body ex-list">
              {pushes.map((a) => (
                <div key={a.id} className="ex wide">
                  <span className="lang" style={{ alignSelf: "center" }}>PUSH</span>
                  <span><span className="ex-title">{a.title}</span><span className="ex-sub" style={{ display: "block" }}>{a.detail}</span></span>
                  <span style={{ display: "flex", gap: 12, alignItems: "center" }}><span className="num strong" style={{ color: "var(--money)" }}>{eur0(a.eur)}</span><button className="btn sm primary" onClick={() => s.approve(a)}>Send push list</button></span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="panel">
          <div className="panel-head"><h2>By product</h2><span className="hint">Sold against plan per country: where it sells and where it doesn't</span></div>
          <div className="table-wrap" style={{ marginTop: 8 }}>
            <table>
              <thead><tr><th>Product</th><th className="r">Bought</th><th>Sold vs plan</th><th className="r">Left at the end</th><th className="r">At risk</th><th>By country, % of plan</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.plan.item.sku} className="click" onClick={() => go({ name: "product", id: r.plan.item.sku })}>
                    <td><div className="strong">{r.plan.item.name}</div><div className="small">{r.plan.item.lookalike ? "New this season · forecast from a look-alike" : r.plan.item.sku}</div></td>
                    <td className="r num">{num(r.bought)}</td>
                    <td style={{ minWidth: 170 }}>
                      <div className="st-bar"><i style={{ width: `${r.soldPct * 100}%` }} /><b style={{ left: `${r.planPct * 100}%` }} /></div>
                      <div className="small">{Math.round(r.soldPct * 100)}% sold · plan {Math.round(r.planPct * 100)}%</div>
                    </td>
                    <td className="r num">{num(r.leftover)}{r.late.length > 0 && <div className="small" style={{ color: "var(--warn)" }}>{num(r.late.reduce((a, l) => a + l.qty, 0))} land after the season</div>}</td>
                    <td className="r num strong">{eur0(r.atRisk)}</td>
                    <td><div className="cc">{r.countries.map((c) => (
                      <span key={c.c} title={`${COUNTRY_NAME[c.c]}: ${Math.round(c.ratio * 100)}% of plan`} className={c.ratio >= Math.max(0.8, 1.15 * (r.soldPct / r.planPct)) ? "hi" : c.ratio < 0.6 ? "lo" : ""}>{c.c} {Math.round(c.ratio * 100)}</span>
                    ))}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {late.length > 0 && (
          <section className="panel">
            <div className="panel-head"><h2>Top-up orders landing after the season</h2><span className="hint">From the inbound desk's live ETAs</span></div>
            <div className="panel-body ex-list">
              {late.map((l) => (
                <div key={l.label + l.r.plan.item.sku} className="ex wide">
                  <span className="lang" style={{ alignSelf: "center" }}>LATE</span>
                  <span><span className="ex-title">{num(l.qty)} × {l.r.plan.item.name}</span><span className="ex-sub" style={{ display: "block" }}>{l.label} · free at the DC {day(l.ready)}, after the last Christmas delivery. Goes straight into next year's stock.</span></span>
                  <span className="ex-eur">{eur0(l.qty * l.r.plan.cost)}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
