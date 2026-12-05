import { useState } from "react";
import { Brain } from "lucide-react";
import { Topbar } from "../../App";
import { useSales } from "../store";
import { day, eur0 } from "../../engine/format";
import { rhythm } from "../engine";
import { productBySku } from "../data";
import { LangPill, Rhythm, Signal } from "../ui";

export function Customers({ id }: { id?: string }) {
  const s = useSales();
  const [sel, setSel] = useState(id ?? s.customers[0].id);
  const c = s.customers.find((x) => x.id === sel)!;
  const r = rhythm(c.history, s.today);
  const open = s.orders.filter((o) => o.customerId === c.id);
  const memory = Object.entries(c.aliases);

  return (
    <>
      <Topbar title="Customers" sub="Ordering rhythm, credit, autopilot and what the desk has learned about each customer" />
      <div className="page">
        <div className="cust-grid">
          <section className="panel">
            <div className="table-wrap">
              <table>
                <thead><tr><th>Customer</th><th>Orders, last 12 months</th><th>Signal</th><th className="r">Open</th><th className="r">Credit</th><th className="r">Autopilot</th></tr></thead>
                <tbody>
                  {s.customers.map((x) => {
                    const used = (x.openBalance / x.creditLimit) * 100;
                    return (
                      <tr key={x.id} className={`click${x.id === sel ? " on" : ""}`} onClick={() => setSel(x.id)}>
                        <td className="cust-name"><div className="strong"><LangPill lang={x.lang} /> {x.name}</div><div className="small">{x.city} · {x.desk}</div></td>
                        <td><Rhythm c={x} today={s.today} width={150} /></td>
                        <td><Signal c={x} today={s.today} /></td>
                        <td className="r num">{s.orders.filter((o) => o.customerId === x.id).length || "—"}</td>
                        <td className="r num" style={{ color: x.overdueDays > 30 ? "var(--fail)" : undefined }}>{Math.round(used)}%{x.overdueDays > 30 && <div className="small" style={{ color: "var(--fail)" }}>{x.overdueDays} days overdue</div>}</td>
                        <td className="r" onClick={(e) => e.stopPropagation()}>
                          <button className="switch" role="switch" aria-checked={x.autopilot} aria-label={`Autopilot for ${x.name}`} onClick={() => s.setAutopilot(x.id, !x.autopilot)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="muted" style={{ fontSize: 12.5, padding: "12px 20px 16px" }}>Autopilot books an order with no one touching it only when every line is matched at 97%+, every check passes and the order is under the customer's limit. Everything else still goes to a person.</p>
          </section>

          <section className="panel">
            <div className="panel-head"><h2>{c.name}</h2></div>
            <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className={`rhythm-note ${r.signal ?? ""}`}><b>{r.signal === "late" ? "Ordering late" : r.signal === "shrinking" ? "Orders shrinking" : "On rhythm"}.</b> {r.text}{r.signal && ` Last order ${day(c.history.at(-1)!.date)}. Worth a call from the ${c.desk}.`}</div>
              <Rhythm c={c} today={s.today} width={460} />
              <dl className="kv">
                <dt>Contact</dt><dd>{c.contact} · {c.email}</dd>
                <dt>Terms</dt><dd>List − {c.discountPct}% · delivery {c.transitDays} working day{c.transitDays > 1 ? "s" : ""} from the DC</dd>
                <dt>Credit</dt><dd>{eur0(c.openBalance)} of {eur0(c.creditLimit)}{c.overdueDays ? ` · oldest invoice ${c.overdueDays} days` : " · nothing overdue"}</dd>
                <dt>Open orders</dt><dd>{open.length ? open.map((o) => o.id).join(", ") : "None"}</dd>
                <dt>Autopilot</dt><dd>{c.autopilot ? `On, up to ${eur0(c.autopilotMaxEur)} per order` : "Off"}</dd>
              </dl>
              <div>
                <h3 className="mem-h"><Brain size={15} aria-hidden /> What the desk has learned about {c.short}</h3>
                {memory.length ? (
                  <ul className="memory">
                    {memory.map(([said, a]) => (
                      <li key={said}><span>“{said}”</span><span>→ <b className="num">{a.sku}</b> {productBySku(a.sku).name}</span>
                        <span className="small">{a.by === "you" ? "taught by you today" : `taught by ${a.by}, ${day(a.on)}`}</span></li>
                    ))}
                  </ul>
                ) : <p className="muted" style={{ fontSize: 13 }}>Nothing yet. Every correction on one of their orders is remembered here.</p>}
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
