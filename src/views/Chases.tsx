import { Topbar, useNav } from "../App";
import { useDesk } from "../store";
import { supplierById } from "../data/suppliers";
import { config } from "../config";
import { daysBetween } from "../engine/checks";
import { day } from "../engine/format";

const META = {
  waiting: { label: "Waiting for reply", cls: "b-warn" },
  replied: { label: "Replied · read back in", cls: "b-sea" },
  uploaded: { label: "Document uploaded", cls: "b-money" },
};

export function Chases() {
  const go = useNav();
  const { chases, shipments } = useDesk();
  const known = new Set(shipments.map((s) => s.id));
  return (
    <>
      <Topbar title="Supplier chases" sub="Every open request to a supplier, in their language, with replies read back into the file" />
      <div className="page">
        <section className="panel">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Supplier</th><th>Asking for</th><th>Language</th><th>Sent</th><th className="r">Age</th><th>Status</th><th /></tr></thead>
              <tbody>
                {chases.map((c) => {
                  const age = daysBetween(c.sentAt.slice(0, 10), config.today);
                  return (
                    <tr key={c.id}>
                      <td className="strong">{supplierById(c.supplierId).short}</td>
                      <td>{c.asking}</td>
                      <td>{c.lang === "ZH" ? "中文" : "English"}</td>
                      <td className="num">{day(c.sentAt.slice(0, 10))}, {c.sentAt.slice(11)}</td>
                      <td className="r" style={{ color: age >= 3 && c.status === "waiting" ? "var(--fail)" : undefined }}>{age === 0 ? "today" : `${age} d`}</td>
                      <td><span className={`badge ${META[c.status].cls}`}>{META[c.status].label}</span></td>
                      <td className="r">{known.has(c.shipmentId) && <button className="link" onClick={() => go({ name: "file", id: c.shipmentId })}>Open file</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 12.5, padding: "12px 20px 16px" }}>Unanswered chases get a polite reminder after 3 days, and the buyer is told if the shipment is due within 10 days.</p>
        </section>
      </div>
    </>
  );
}
