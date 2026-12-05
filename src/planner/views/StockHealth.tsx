import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Topbar, useNav } from "../../App";
import { config } from "../../config";
import { Bars } from "../../components/charts";
import { daysBetween } from "../../engine/checks";
import { eur0, num } from "../../engine/format";
import { usePlanner } from "../store";
import { markdownOptions } from "../engine";
import { BuyerSeg, HealthBadge, KindBadge } from "../ui";
import { PLAN_RIGHT } from "./PlanHome";

const BANDS: [string, number][] = [["Under 3 months", 90], ["3–6 months", 180], ["6–12 months", 365], ["Over a year", Infinity]];

export function StockHealth() {
  const go = useNav();
  const s = usePlanner();
  const [open, setOpen] = useState<string | null>(null);
  const plans = s.plans.filter((p) => s.buyer === "all" || p.item.buyer === s.buyer);
  const value = plans.reduce((a, p) => a + p.value, 0);
  const band = BANDS.map(([label, max], i) => ({
    label, value: plans.reduce((a, p) => a + p.item.lots.filter((l) => { const d = daysBetween(l.on, s.today); return d <= max && d > (i ? BANDS[i - 1][1] : -1); }).reduce((x, l) => x + l.qty * p.cost, 0), 0),
  }));
  const stuck = plans.filter((p) => p.health === "slow" || p.health === "dead").sort((a, b) => b.value - a.value);
  const holding = plans.reduce((a, p) => a + p.holdingYear, 0);

  return (
    <>
      <Topbar title="Stock health" sub="What's stuck, what it costs to hold, and what to do about it" right={PLAN_RIGHT} />
      <div className="page">
        <section className="panel">
          <dl className="ledger">
            <div><dt>Stock at landed cost</dt><dd>{eur0(value)}</dd><div className="delta">{plans.length} products{s.buyer !== "all" ? `, ${s.buyer}` : ""}</div></div>
            <div><dt>Cost of holding it, a year</dt><dd>{eur0(holding)}</dd><div className="delta">{config.planner.holdingPct * 100}% of value: storage, capital, damage, obsolescence</div></div>
            <div><dt>Slow and dead stock</dt><dd>{eur0(stuck.reduce((a, p) => a + p.value, 0))}</dd><div className="delta">{stuck.length} products over 26 weeks of cover or a year old</div></div>
            <div><dt>Older than a year</dt><dd>{eur0(band[3].value)}</dd><div className="delta">Every month waiting costs {eur0((band[3].value * config.planner.holdingPct) / 12)}</div></div>
          </dl>
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Stock by age</h2><span className="hint">Value at landed cost, by receipt date</span></div>
          <div className="panel-body"><Bars rows={band.map((b) => ({ label: b.label, value: b.value, display: eur0(b.value) }))} /></div>
        </section>

          <section className="panel">
            <div className="panel-head"><h2>Slow and dead stock</h2><span className="hint">Every option compared in euros</span><BuyerSeg value={s.buyer} onChange={s.setBuyer} /></div>
            <div className="table-wrap" style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th /><th>Product</th><th className="r">Stock</th><th className="r">Oldest</th><th className="r">Holding a year</th><th>Best option</th><th /></tr></thead>
                <tbody>
                  {stuck.map((p) => {
                    const units = Math.max(0, p.item.onHand - p.reserved);
                    const opts = markdownOptions(units, p.forecast, p.price, p.cost);
                    const best = [...opts].sort((a, b) => b.net - a.net)[0];
                    const act = s.actions.find((a) => a.id === `md:${p.item.sku}`) ?? s.actions.find((a) => a.kind === "postpone" && a.sku === p.item.sku);
                    const done = s.decided.find((d) => d.id === `md:${p.item.sku}` || (d.kind === "postpone" && d.title.includes(p.item.name)));
                    const on = open === p.item.sku;
                    return (
                      <Fragment key={p.item.sku}>
                        <tr className="click" onClick={() => setOpen(on ? null : p.item.sku)} aria-expanded={on}>
                          <td style={{ width: 20 }}>{on ? <ChevronDown size={15} aria-hidden /> : <ChevronRight size={15} aria-hidden />}</td>
                          <td><div className="strong">{p.item.name}</div><div className="small"><HealthBadge h={p.health} /> {p.coverWeeks === null ? "no demand" : `${Math.round(p.coverWeeks)} weeks of cover`}</div></td>
                          <td className="r num">{num(p.item.onHand)}<div className="small">{eur0(p.value)}</div></td>
                          <td className="r num">{Math.round(p.oldestDays / 30)} mo</td>
                          <td className="r num" style={{ color: "var(--fail)" }}>{eur0(p.holdingYear)}</td>
                          <td><b>{best.label}</b><div className="small">{best.key === "hold" ? "Sells through at full price" : `+${eur0(best.net - opts[0].net)} vs holding`}</div></td>
                          <td className="r" onClick={(e) => e.stopPropagation()}>
                            {done ? <span className="badge b-money">Approved</span> : act ? <button className="btn sm" onClick={() => s.approve(act)}>{act.kind === "postpone" ? "Postpone PO" : "Approve"}</button> : null}
                          </td>
                        </tr>
                        {on && (
                          <tr><td /><td colSpan={6} style={{ background: "#f8fafb" }}>
                            <table className="inner">
                              <thead><tr><th>Option, next 26 weeks</th><th className="r">Units sold</th><th className="r">Revenue</th><th className="r">Unsold, at stock-buyer price</th><th className="r">Holding cost</th><th className="r">Net</th></tr></thead>
                              <tbody>{opts.map((o) => (
                                <tr key={o.key} className={o.key === best.key ? "on" : ""}><td>{o.label}</td><td className="r num">{num(o.sold)}</td><td className="r num">{eur0(o.revenue)}</td><td className="r num">{eur0(o.leftover)}</td><td className="r num">{o.holding ? `−${eur0(o.holding)}` : "—"}</td><td className="r num strong">{eur0(o.net)}</td></tr>
                              ))}</tbody>
                            </table>
                            {act && <p className="small" style={{ marginTop: 8 }}><KindBadge k={act.kind} /> {act.detail}</p>}
                            <button className="link" style={{ marginTop: 8 }} onClick={() => go({ name: "product", id: p.item.sku })}>Open the product</button>
                          </td></tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="muted" style={{ fontSize: 12.5, padding: "10px 20px 16px" }}>A markdown is assumed to lift weekly sales ×1.8 at 15% off, ×2.8 at 30% and ×4.2 at 50%. The pilot replaces this with Koopman's own markdown history. A stock buyer pays {config.planner.clearancePct * 100}% of landed cost.</p>
          </section>
      </div>
    </>
  );
}
