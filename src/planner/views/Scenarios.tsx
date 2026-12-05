import { useMemo, useState } from "react";
import { Topbar, useNav } from "../../App";
import { useDesk } from "../../store";
import { useSales } from "../../sales/store";
import { suppliers } from "../../data/suppliers";
import { docOf } from "../../engine/checks";
import { eur0, num } from "../../engine/format";
import { usePlanner } from "../store";
import { addDays, planAll, poDrafts, seasonRow, type Env } from "../engine";
import { planItems } from "../data";
import type { Plan } from "../types";
import { PLAN_RIGHT } from "./PlanHome";

const GROUPS = ["All", "Cooking", "Electronics", "Christmas", "Garden", "Tools"];

interface Sc { group: string; demand: number; ship: string; weeks: number; supplier: string; price: number }
const NONE: Sc = { group: "Christmas", demand: 0, ship: "SH-1001", weeks: 0, supplier: "S2", price: 0 };
const PRESETS: { label: string; sc: Sc }[] = [
  { label: "Christmas sells 20% below plan", sc: { ...NONE, group: "Christmas", demand: -20 } },
  { label: "MSKU4821930 three weeks late", sc: { ...NONE, ship: "SH-1001", weeks: 3 } },
  { label: "Brightlite raises prices 5%", sc: { ...NONE, supplier: "S2", price: 5 } },
  { label: "Garden spring 20% stronger", sc: { ...NONE, group: "Garden", demand: 20 } },
];

function metrics(plans: Plan[]) {
  const rows = plans.filter((p) => p.item.season === "christmas").map((p) => seasonRow(p, plans));
  const served = (p: Plan) => p.forecast.slice(0, 13).map((f, k) => f - p.short[k]);
  const rev = plans.reduce((a, p) => a + served(p).reduce((x, u) => x + u * p.price, 0), 0);
  const cost = plans.reduce((a, p) => a + served(p).reduce((x, u) => x + u * p.cost, 0), 0);
  return {
    short: plans.filter((p) => p.shortUnits13 > 0).length,
    shortEur: plans.reduce((a, p) => a + p.shortUnits13 * p.price, 0),
    stock13: plans.reduce((a, p) => a + Math.max(0, p.stock[12]) * p.cost, 0),
    leftover: rows.reduce((a, r) => a + r.atRisk, 0),
    pos: poDrafts(plans).reduce((a, d) => a + d.value, 0),
    margin: rev ? (rev - cost) / rev : 0,
  };
}

export function Scenarios() {
  const go = useNav();
  const desk = useDesk();
  const sales = useSales();
  const s = usePlanner();
  const [sc, setSc] = useState<Sc>(NONE);
  const incoming = desk.shipments.filter((x) => !x.booked && !docOf(x, "GOODS_RECEIPT")).sort((a, b) => a.eta.localeCompare(b.eta));

  const base: Env = { items: planItems, shipments: desk.shipments, checks: desk.checks, orders: sales.orders, pos: s.pos, today: s.today, adj: s.adj };
  const test = useMemo(() => planAll({
    ...base,
    shipments: desk.shipments.map((x) => (x.id === sc.ship && sc.weeks ? { ...x, eta: addDays(x.eta, sc.weeks * 7) } : x)),
    demandMult: (it) => (sc.demand && (sc.group === "All" || it.group === sc.group) ? 1 + sc.demand / 100 : 1),
    costMult: (it) => (sc.price && it.supplierId === sc.supplier ? 1 + sc.price / 100 : 1),
  }), [sc, desk.shipments, desk.checks, sales.orders, s.pos, s.adj]);

  const a = metrics(s.plans), b = metrics(test);
  const changed = sc.demand !== 0 || sc.weeks !== 0 || sc.price !== 0;
  const rowsM: [string, keyof typeof a, (n: number) => string, boolean][] = [
    ["Products that run short in the next 13 weeks", "short", (n) => num(n), true],
    ["Orders that can't be served, 13 weeks", "shortEur", eur0, true],
    ["Stock value in 13 weeks, at landed cost", "stock13", eur0, true],
    ["Christmas left over at the end of the season", "leftover", eur0, true],
    ["Reorders due in the next two weeks, PO value", "pos", eur0, true],
    ["Margin on the next 13 weeks' sales", "margin", (n) => `${(n * 100).toFixed(1)}%`, false],
  ];
  const hit = test.map((p, i) => ({ p, d: (p.shortUnits13 - s.plans[i].shortUnits13) * p.price, v: (Math.max(0, p.stock[12]) - Math.max(0, s.plans[i].stock[12])) * p.cost }))
    .filter((x) => Math.abs(x.d) > 50 || Math.abs(x.v) > 500).sort((x, y) => Math.abs(y.d) + Math.abs(y.v) - Math.abs(x.d) - Math.abs(x.v)).slice(0, 6);

  const seg = (vals: number[], cur: number, on: (v: number) => void, fmt: (v: number) => string, label: string) => (
    <div className="seg" role="group" aria-label={label}>{vals.map((v) => <button key={v} aria-pressed={cur === v} onClick={() => on(v)}>{fmt(v)}</button>)}</div>
  );
  const pctFmt = (v: number) => (v === 0 ? "0" : `${v > 0 ? "+" : ""}${v}%`);

  return (
    <>
      <Topbar title="Scenarios" sub="Test a change before it happens: demand, a late container, a supplier price" right={PLAN_RIGHT} />
      <div className="page">
        <section className="panel">
          <div className="panel-head"><h2>What if…</h2><span className="hint">Runs the same plan again with your change. Nothing is saved.</span></div>
          <div className="panel-body sc-grid">
            <label>Demand</label>
            <div className="sc-row">
              <select value={sc.group} onChange={(e) => setSc({ ...sc, group: e.target.value })} aria-label="Product group">{GROUPS.map((g) => <option key={g}>{g}</option>)}</select>
              {seg([-20, -10, 0, 10, 20], sc.demand, (v) => setSc({ ...sc, demand: v }), pctFmt, "Demand change")}
            </div>
            <label>Late container</label>
            <div className="sc-row">
              <select value={sc.ship} onChange={(e) => setSc({ ...sc, ship: e.target.value })} aria-label="Container">{incoming.map((x) => <option key={x.id} value={x.id}>{x.containerNo} · {x.productGroup}</option>)}</select>
              {seg([0, 1, 2, 3, 4], sc.weeks, (v) => setSc({ ...sc, weeks: v }), (v) => (v ? `${v} wk` : "On time"), "Weeks late")}
            </div>
            <label>Supplier price</label>
            <div className="sc-row">
              <select value={sc.supplier} onChange={(e) => setSc({ ...sc, supplier: e.target.value })} aria-label="Supplier">{suppliers.map((x) => <option key={x.id} value={x.id}>{x.short}</option>)}</select>
              {seg([0, 3, 5, 10], sc.price, (v) => setSc({ ...sc, price: v }), pctFmt, "Price change")}
            </div>
            <label>Try</label>
            <div className="examples" style={{ marginTop: 0 }}>{PRESETS.map((x) => <button key={x.label} onClick={() => setSc(x.sc)}>{x.label}</button>)}
              {changed && <button onClick={() => setSc(NONE)}>Reset</button>}</div>
          </div>
        </section>

        <div className="grid-2">
          <section className="panel">
            <div className="panel-head"><h2>Effect</h2><span className="hint">Today's plan against the scenario</span></div>
            <div className="table-wrap" style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th>Measure</th><th className="r">Today's plan</th><th className="r">Scenario</th><th className="r">Change</th></tr></thead>
                <tbody>{rowsM.map(([label, k, fmt, lowerIsBetter]) => {
                  const d = b[k] - a[k];
                  const tiny = Math.abs(d) < (k === "margin" ? 0.0005 : k === "short" ? 0.5 : 1);
                  const bad = lowerIsBetter ? d > 0 : d < 0;
                  return (
                    <tr key={k}><td>{label}</td><td className="r num">{fmt(a[k])}</td><td className="r num strong">{fmt(b[k])}</td>
                      <td className="r num" style={{ color: tiny ? "var(--ink-3)" : bad ? "var(--fail)" : "var(--money)", fontWeight: 650 }}>{tiny ? "—" : `${d > 0 ? "+" : "−"}${fmt(Math.abs(d)).replace("−", "")}`}</td></tr>
                  );
                })}</tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Products most affected</h2></div>
            <div className="panel-body ex-list">
              {hit.map(({ p, d, v }) => (
                <button key={p.item.sku} className="ex wide" onClick={() => go({ name: "product", id: p.item.sku })}>
                  <span className="lang" style={{ alignSelf: "center" }}>{p.cls}</span>
                  <span><span className="ex-title">{p.item.name}</span><span className="ex-sub" style={{ display: "block" }}>{Math.abs(d) > 50 ? `${d > 0 ? "+" : "−"}${eur0(Math.abs(d))} orders unserved` : ""}{Math.abs(d) > 50 && Math.abs(v) > 500 ? " · " : ""}{Math.abs(v) > 500 ? `${v > 0 ? "+" : "−"}${eur0(Math.abs(v))} stock in 13 weeks` : ""}</span></span>
                  <span />
                </button>
              ))}
              {!hit.length && <p className="muted" style={{ padding: "12px 0" }}>{changed ? "No product changes much: there is enough stock and supply to absorb it." : "Pick a change above, or try one of the examples."}</p>}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
