import { useNav, Topbar } from "../App";
import { useDesk } from "../store";
import { Sea } from "../components/Sea";
import { Bars, LineChart } from "../components/charts";
import { CheckIcon } from "../components/ui";
import { monthCaught, resolvedCatches, touchlessByWeek } from "../data/history";
import { supplierById } from "../data/suppliers";
import { daysBetween } from "../engine/checks";
import { day, eur0 } from "../engine/format";
import type { CheckKind } from "../types";

const KIND_LABEL: Record<CheckKind, string> = {
  price: "Price above PO", quantity: "Quantity difference", documents: "Missing documents", identity: "Container mismatch",
  weight: "Weight mismatch", duplicate: "Duplicate invoice", totals: "Totals don't add up", priceCreep: "Price creep",
};

export function Overview() {
  const go = useNav();
  const { shipments, checks, claims } = useDesk();

  const open = shipments.filter((s) => !s.booked).flatMap((s) => checks.get(s.id)!.filter((c) => c.status === "fail" || c.status === "warn").map((c) => ({ s, c })));
  const openEur = open.filter((o) => o.c.status === "fail" && o.c.kind !== "duplicate").reduce((a, o) => a + o.c.eur, 0);
  const dupEur = open.filter((o) => o.c.kind === "duplicate").reduce((a, o) => a + o.c.eur, 0);
  const decResolved = resolvedCatches.filter((r) => r.date >= "2026-12-01").reduce((a, r) => a + r.eur, 0) + claims.reduce((a, c) => a + c.eur, 0);
  const caught = decResolved + openEur + dupEur;
  const ahead = open.filter((o) => o.c.status === "fail" && o.c.foundOn && o.c.foundOn < o.s.eta).map((o) => daysBetween(o.c.foundOn!, o.s.eta));
  const avgAhead = ahead.length ? Math.round(ahead.reduce((a, b) => a + b, 0) / ahead.length) : 0;
  const last = touchlessByWeek[touchlessByWeek.length - 1], first = touchlessByWeek[0];

  const byKind = new Map<string, number>();
  for (const o of open) byKind.set(KIND_LABEL[o.c.kind], (byKind.get(KIND_LABEL[o.c.kind]) ?? 0) + 1);
  const kindRows = [...byKind.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value, display: `${value} open` }));
  const top = open.filter((o) => o.c.status === "fail").sort((a, b) => b.c.eur - a.c.eur).slice(0, 6);

  return (
    <>
      <Topbar title="Inbound overview" sub="Every supplier shipment, checked from purchase order to goods receipt" />
      <div className="page">
        <section className="panel" aria-label="Value ledger">
          <dl className="ledger">
            <div><dt>Caught, {monthCaught.label}</dt><dd className="money-v">{eur0(caught)}</dd>
              <div className="delta">{monthCaught.previousLabel}: {eur0(monthCaught.previous)} · includes {eur0(dupEur)} duplicate held</div></div>
            <div><dt>Shipment files with no one touching them</dt><dd>{last.value}%<small>this week</small></dd>
              <div className="delta"><b>+{last.value - first.value} pts</b> since go-live ({first.value}%)</div></div>
            <div><dt>Problems found before the container lands</dt><dd>{avgAhead}<small>days ahead, on average</small></dd>
              <div className="delta">{ahead.length} of {open.filter((o) => o.c.status === "fail").length} open problems caught at sea</div></div>
            <div><dt>Time per shipment file</dt><dd>11<small>min</small></dd>
              <div className="delta"><b>−27 min</b> vs 38 min before go-live</div></div>
          </dl>
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Inbound containers</h2><span className="hint">Placed by days until they reach port. Problems surface while the goods are still at sea.</span></div>
          <Sea onOpen={(id) => go({ name: "file", id })} />
        </section>

        <div className="grid-2">
          <section className="panel">
            <div className="panel-head"><h2>Needs a person</h2><span className="hint">Largest money first</span>
              <button className="link end" onClick={() => go({ name: "shipments" })}>All shipments</button></div>
            <div className="panel-body ex-list">
              {top.map(({ s, c }) => (
                <button key={s.id + c.id} className="ex" onClick={() => go({ name: "file", id: s.id })}>
                  <CheckIcon status={c.status} />
                  <span><span className="ex-title">{c.title}</span>
                    <span className="ex-sub" style={{ display: "block" }}>{s.poNumber} · {supplierById(s.supplierId).short} · ETA {day(s.eta)}</span></span>
                  <span className="ex-eur">{c.eur ? eur0(c.eur) : ""}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Handled with no one touching them</h2><span className="hint">Share of shipment files, by week</span></div>
            <div className="panel-body"><LineChart points={touchlessByWeek} /></div>
          </section>
        </div>

        <div className="grid-2">
          <section className="panel">
            <div className="panel-head"><h2>Recently recovered</h2><span className="hint">Value ledger</span></div>
            <div className="panel-body table-wrap">
              <table>
                <thead><tr><th>Date</th><th>PO</th><th>Supplier</th><th>What was caught</th><th>Outcome</th><th className="r">Value</th></tr></thead>
                <tbody>
                  {resolvedCatches.map((r) => (
                    <tr key={r.po}><td className="num">{day(r.date)}</td><td className="num">{r.po}</td><td>{r.supplier}</td><td>{r.what}</td>
                      <td className="small">{r.outcome}</td><td className="r strong">{r.eur ? eur0(r.eur) : "—"}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Open problems by type</h2></div>
            <div className="panel-body"><Bars rows={kindRows} /></div>
          </section>
        </div>
      </div>
    </>
  );
}
