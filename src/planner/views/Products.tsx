import { Topbar, useNav } from "../../App";
import { useDesk } from "../../store";
import { day, num } from "../../engine/format";
import { usePlanner } from "../store";
import { BuyerSeg, HealthBadge, ReorderCell } from "../ui";
import { PLAN_RIGHT } from "./PlanHome";

export function Products() {
  const go = useNav();
  const s = usePlanner();
  const { delays } = useDesk();
  const rows = s.plans.filter((p) => s.buyer === "all" || p.item.buyer === s.buyer)
    .sort((a, b) => (a.orderBy ?? 99) - (b.orderBy ?? 99) || b.shortUnits13 - a.shortUnits13 || a.item.sku.localeCompare(b.item.sku));
  return (
    <>
      <Topbar title="Products" sub="Stock, what's coming, cover and when to reorder, for every product" right={PLAN_RIGHT} />
      <div className="page">
        <section className="panel">
          <div className="panel-head"><h2>{rows.length} products</h2><span className="hint">Sorted by what needs ordering first</span><BuyerSeg value={s.buyer} onChange={s.setBuyer} /></div>
          <div className="table-wrap" style={{ marginTop: 8 }}>
            <table>
              <thead><tr><th>Product</th><th className="r">Free now</th><th>Next arrival</th><th className="r">Cover</th><th className="r">Short, 13 wks</th><th>Reorder</th><th className="r">Forecast accuracy</th><th>Health</th></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const next = p.arrivals[0];
                  const late = next?.ship && delays[next.ship];
                  return (
                    <tr key={p.item.sku} className="click" onClick={() => go({ name: "product", id: p.item.sku })}>
                      <td><div className="strong">{p.item.name}</div><div className="small">{p.item.sku} · {p.item.buyer} · class {p.cls}</div></td>
                      <td className="r num">{num(Math.max(0, p.item.onHand - p.reserved))}{p.reserved > 0 && <div className="small">{num(p.reserved)} on open orders</div>}</td>
                      <td className="num">{next ? <>{num(next.qty)} · {day(next.ready)}<div className="small" style={{ color: late ? "var(--fail)" : next.risk?.length ? "var(--warn)" : undefined }}>{late ? `delayed ${late.days} days` : next.risk?.length ? "open problem at the inbound desk" : next.po ? "PO, not shipped" : "at sea"}</div></> : <span className="muted">—</span>}</td>
                      <td className="r num">{p.item.season === "christmas" ? "—" : p.coverWeeks === null ? (p.item.onHand ? "no demand" : "—") : `${p.coverWeeks.toFixed(p.coverWeeks < 10 ? 1 : 0)} wks`}</td>
                      <td className="r num" style={{ color: p.shortUnits13 ? "var(--fail)" : undefined, fontWeight: p.shortUnits13 ? 650 : undefined }}>{p.shortUnits13 ? num(p.shortUnits13) : "—"}</td>
                      <td><ReorderCell p={p} /></td>
                      <td className="r num">{p.accuracy === null ? "—" : `${Math.round(p.accuracy * 100)}%`}{p.naive !== null && <div className="small">last year: {Math.round(p.naive * 100)}%</div>}</td>
                      <td><HealthBadge h={p.health} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
