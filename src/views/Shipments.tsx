import { useState } from "react";
import { useNav, Topbar } from "../App";
import { useDesk } from "../store";
import { supplierById } from "../data/suppliers";
import { config } from "../config";
import { daysBetween } from "../engine/checks";
import { day, eur0 } from "../engine/format";
import { DocChips, StatusBadge, atStake, openFails, statusMeta } from "../components/ui";
import { MiniVoyage } from "../components/Voyage";
import type { ShipmentStatus } from "../types";

const ORDER: (ShipmentStatus | "all")[] = ["all", "needs-attention", "docs-missing", "at-sea", "arriving", "matched", "booked"];

export function Shipments() {
  const go = useNav();
  const { shipments, checks, status } = useDesk();
  const [tab, setTab] = useState<ShipmentStatus | "all">("all");
  const rank = (s: ShipmentStatus) => ORDER.indexOf(s);
  const rows = shipments
    .filter((s) => tab === "all" || status.get(s.id) === tab)
    .sort((a, b) => rank(status.get(a.id)!) - rank(status.get(b.id)!) || a.eta.localeCompare(b.eta));
  const count = (t: ShipmentStatus | "all") => (t === "all" ? shipments.length : shipments.filter((s) => status.get(s.id) === t).length);

  return (
    <>
      <Topbar title="Shipments" sub="One file per purchase order and container" />
      <div className="page">
        <section className="panel">
          <div className="tabs" role="tablist">
            {ORDER.map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                {t === "all" ? "All" : statusMeta[t].label.split(" · ")[0]} <span className="n">{count(t)}</span>
              </button>
            ))}
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>PO / supplier</th><th>Product group</th><th>Container</th><th>Documents</th><th>Voyage</th><th>ETA</th><th>Status</th><th className="r">At stake</th></tr></thead>
              <tbody>
                {rows.map((s) => {
                  const cs = checks.get(s.id)!;
                  const st = status.get(s.id)!;
                  const d = daysBetween(config.today, s.eta);
                  const fails = openFails(cs).length;
                  return (
                    <tr key={s.id} className="click" onClick={() => go({ name: "file", id: s.id })}>
                      <td><div className="strong num">{s.poNumber}</div><div className="small">{supplierById(s.supplierId).short}</div></td>
                      <td>{s.productGroup}<div className="small">{s.buyer}</div></td>
                      <td className="num">{s.containerNo}<div className="small">{s.vessel}</div></td>
                      <td><DocChips s={s} /></td>
                      <td><MiniVoyage s={s} problem={fails > 0} /></td>
                      <td className="num">{day(s.eta)}<div className="small">{d > 0 ? `in ${d} days` : d === 0 ? "today" : "arrived"}</div></td>
                      <td><StatusBadge status={st} />{fails > 0 && <div className="small" style={{ marginTop: 3 }}>{fails} problem{fails > 1 ? "s" : ""}</div>}</td>
                      <td className="r strong" style={{ color: atStake(cs) ? "var(--fail)" : undefined }}>{atStake(cs) ? eur0(atStake(cs)) : "—"}</td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={8} className="muted" style={{ padding: 28, textAlign: "center" }}>No shipments with this status right now.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
