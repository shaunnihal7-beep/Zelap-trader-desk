import { useState } from "react";
import { AlarmClock, PhoneCall, Ship, TreePine } from "lucide-react";
import { Topbar, useNav } from "../../App";
import { useDesk } from "../../store";
import { useSales } from "../store";
import { Bars, LineChart } from "../../components/charts";
import { CheckIcon, StatusBadge } from "../../components/ui";
import { supplierById } from "../../data/suppliers";
import { day, eur0, num } from "../../engine/format";
import { customerById, matchedByWeek, ordersByDesk } from "../data";
import { rhythm } from "../engine";
import { daysBetween } from "../../engine/checks";
import { LangPill, PURPOSE } from "../ui";
import { DelayDrawer } from "./DelayDrawer";
import type { Shipment } from "../../types";

export function SalesOverview() {
  const go = useNav();
  const desk = useDesk();
  const s = useSales();
  const [review, setReview] = useState<string | null>(null);

  const caught = s.history.filter((h) => h.date >= "2026-12-01").reduce((a, h) => a + h.eur, 0) + s.events.reduce((a, e) => a + e.eur, 0);
  const auto = s.items.filter((i) => i.status === "autopilot").length;
  const booked = auto + s.items.filter((i) => i.handled?.kind === "booked").length;
  const person = s.items.filter((i) => i.status === "needs-attention");
  const first = matchedByWeek[0], last = matchedByWeek.at(-1)!;

  // Open orders waiting on each container, from the live reservations.
  const waiting = new Map<string, { ship: Shipment; orders: Set<string>; eur: number }>();
  for (const o of s.orders) s.alloc.get(o.id)!.forEach((a, k) => a.segs.forEach((seg) => {
    if (!seg.batch.ship) return;
    const w = waiting.get(seg.batch.ship.id) ?? { ship: seg.batch.ship, orders: new Set(), eur: 0 };
    w.orders.add(o.id); w.eur += seg.qty * o.lines[k].price;
    waiting.set(seg.batch.ship.id, w);
  }));
  const boxes = [...waiting.values()].sort((a, b) => a.ship.eta.localeCompare(b.ship.eta));
  const call = s.customers.map((c) => ({ c, r: rhythm(c.history, s.today) })).filter((x) => x.r.signal);

  return (
    <>
      <Topbar title="Sales overview" sub="Customer messages turned into checked orders, answers and quotes" />
      <div className="page">
        <section className="panel" aria-label="Value ledger">
          <dl className="ledger">
            <div><dt>Caught or added, December so far</dt><dd className="money-v">{eur0(caught)}</dd>
              <div className="delta">Price errors, duplicates, full cartons, substitutes</div></div>
            <div><dt>Order lines matched with no one touching them</dt><dd>{last.value}%<small>this week</small></dd>
              <div className="delta"><b>+{last.value - first.value} pts</b> since go-live ({first.value}%)</div></div>
            <div><dt>Email to confirmed order</dt><dd>22<small>min, median</small></dd>
              <div className="delta"><b>−3 h 48 min</b> vs before go-live</div></div>
            <div><dt>Booked today</dt><dd>{booked}<small>{booked === 1 ? "order" : "orders"}</small></dd>
              <div className="delta">{auto} on autopilot · {person.length} need a person</div></div>
          </dl>
        </section>

        {Object.entries(desk.delays).map(([id, dl]) => {
          const hit = s.impacts.filter((i) => i.moved.some((l) => l.ships.some((x) => x.id === id)));
          const ship = desk.shipments.find((x) => x.id === id)!;
          const sent = s.sentDelays.includes(id);
          const langs = new Set(hit.map((h) => h.customer.lang)).size;
          return (
            <div key={id} className={`result alert${sent ? " sent" : ""}`} role="status">
              <AlarmClock size={26} aria-hidden />
              <div>
                <h2>{sent ? `${hit.length} customers told about the delay, before anyone asked` : `${ship.containerNo} is ${dl.days} days late. ${hit.length} customer orders are affected.`}</h2>
                <p>ETA {day(dl.from)} → {day(dl.to)} (reported to the inbound desk). Every promise was recalculated; {sent ? `messages went out in ${langs} languages.` : `a message is drafted for each customer in their language (${langs} languages).`}</p>
              </div>
              {!sent && hit.length > 0 && <div className="end"><button className="btn primary" onClick={() => setReview(id)}>Review and send</button></div>}
            </div>
          );
        })}

        {desk.pushes.length > 0 && (
          <section className="panel">
            <div className="panel-head"><h2>Push lists from the planner</h2><span className="hint">Christmas items behind plan, offered where they sell. Customers who bought them last season and haven't reordered</span></div>
            <div className="panel-body ex-list">
              {desk.pushes.flatMap((p) => p.customers.map((x) => {
                const c = customerById(x.id);
                return (
                  <button key={p.sku + x.id} className="ex" onClick={() => go({ name: "customers", id: c.id })}>
                    <TreePine size={18} className="st-pass" aria-hidden />
                    <span><span className="ex-title">{c.name}: offer {num(x.qty)} × {p.name}</span>
                      <span className="ex-sub" style={{ display: "block" }}><LangPill lang={c.lang} /> {c.desk} · bought {num(x.qty)} last season, not reordered · sent by the planner at {p.at}</span></span>
                    <span className="ex-sub">Call or add to their next order</span>
                  </button>
                );
              }))}
            </div>
          </section>
        )}

        <section className="panel">
          <div className="panel-head"><h2>Open orders waiting on containers</h2>
            <span className="hint">From the inbound desk: live ETAs and document checks</span></div>
          <div className="table-wrap" style={{ marginTop: 8 }}>
            <table>
              <thead><tr><th>Container</th><th>Supplier</th><th>ETA</th><th>Inbound check</th><th className="r">Orders waiting</th><th className="r">Value waiting</th><th className="r">Demo</th></tr></thead>
              <tbody>
                {boxes.map((w) => (
                  <tr key={w.ship.id}>
                    <td className="num"><Ship size={14} className="muted" style={{ verticalAlign: -2, marginRight: 6 }} aria-hidden /><b>{w.ship.containerNo}</b><div className="small">PO {w.ship.poNumber}</div></td>
                    <td>{supplierById(w.ship.supplierId).short}</td>
                    <td className="num">{day(w.ship.eta)}{desk.delays[w.ship.id] && <div className="small" style={{ color: "var(--fail)" }}>was {day(desk.delays[w.ship.id].from)}</div>}</td>
                    <td><StatusBadge status={desk.status.get(w.ship.id)!} /></td>
                    <td className="r num">{w.orders.size}</td>
                    <td className="r num strong">{eur0(w.eur)}</td>
                    <td className="r">{!desk.delays[w.ship.id] && <button className="btn sm" onClick={() => desk.delay(w.ship.id, 21)} title="Simulates the supplier or carrier reporting a delay to the inbound desk">Simulate 3-week delay</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 12.5, padding: "10px 20px 16px" }}>The delay button is a demo control. Live, the new ETA comes from the supplier's or carrier's email, read by the inbound desk.</p>
        </section>

        <div className="grid-2">
          <section className="panel">
            <div className="panel-head"><h2>Needs a person</h2><span className="hint">Everything else is drafted and waiting for one click</span>
              <button className="link end" onClick={() => go({ name: "inbox" })}>Inbox</button></div>
            <div className="panel-body ex-list">
              {person.map((i) => {
                const top = i.draft!.checks.find((c) => c.status === "fail")!;
                return (
                  <button key={i.m.id} className="ex" onClick={() => go({ name: "message", id: i.m.id })}>
                    <CheckIcon status="fail" />
                    <span><span className="ex-title">{top.title}</span>
                      <span className="ex-sub" style={{ display: "block" }}><LangPill lang={i.c.lang} /> {i.c.short} · {PURPOSE[i.m.purpose]} · {i.draft!.checks.filter((c) => c.status === "fail").length} to resolve</span></span>
                    <span className="ex-eur" style={{ color: "var(--ink)" }}>{eur0(i.draft!.total)}</span>
                  </button>
                );
              })}
              {!person.length && <p className="muted" style={{ padding: "12px 0" }}>Nothing needs a person right now.</p>}
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Lines matched without a person</h2><span className="hint">By week. Every correction teaches it.</span></div>
            <div className="panel-body"><LineChart points={matchedByWeek} /></div>
          </section>
        </div>

        <div className="grid-2">
          <section className="panel">
            <div className="panel-head"><h2>Customers to call</h2><span className="hint">From their ordering rhythm</span>
              <button className="link end" onClick={() => go({ name: "customers" })}>All customers</button></div>
            <div className="panel-body ex-list">
              {call.map(({ c, r }) => (
                <button key={c.id} className="ex" onClick={() => go({ name: "customers", id: c.id })}>
                  <PhoneCall size={18} className={r.signal === "late" ? "st-fail" : "st-warn"} aria-hidden />
                  <span><span className="ex-title">{c.name}</span><span className="ex-sub" style={{ display: "block" }}>{r.text} {c.desk}.</span></span>
                  <span className="ex-sub num">{eur0(c.history.filter((h) => daysBetween(h.date, s.today) <= 365).reduce((a, h) => a + h.eur, 0))} last 12 mo</span>
                </button>
              ))}
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Orders this week by desk</h2><span className="hint">Demo history</span></div>
            <div className="panel-body"><Bars rows={ordersByDesk.map((d) => ({ ...d, display: `${num(d.value)} orders` }))} /></div>
          </section>
        </div>
      </div>
      {review && <DelayDrawer shipId={review} onClose={() => setReview(null)} />}
    </>
  );
}
