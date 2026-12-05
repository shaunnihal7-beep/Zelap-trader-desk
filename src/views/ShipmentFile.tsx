import { useMemo, useState } from "react";
import { ArrowLeft, BookCheck, FileWarning, Gavel, Mail, ShieldCheck } from "lucide-react";
import { useNav } from "../App";
import { useDesk } from "../store";
import { supplierById } from "../data/suppliers";
import { daysBetween, docOf, label } from "../engine/checks";
import { day, eur } from "../engine/format";
import { config } from "../config";
import { CheckIcon, StatusBadge, atStake } from "../components/ui";
import { Voyage } from "../components/Voyage";
import { DocumentPaper } from "../components/DocumentPaper";
import { ChaseDrawer, ClaimDrawer } from "../components/Drawers";
import type { CheckResult, DocType } from "../types";

const RANK: Record<CheckResult["status"], number> = { fail: 0, warn: 1, pending: 2, accepted: 3, pass: 4 };
const PANE_TYPES: DocType[] = ["PO", "INVOICE", "PACKING_LIST", "BL", "CERTIFICATE", "GOODS_RECEIPT"];
const SHORT: Record<DocType, string> = { PO: "PO", INVOICE: "Invoice", PACKING_LIST: "Packing list", BL: "B/L", CERTIFICATE: "Certificate", GOODS_RECEIPT: "Goods receipt" };

export function ShipmentFile({ id }: { id: string }) {
  const go = useNav();
  const { shipments, checks, status, accept, book, notify, chases, claims } = useDesk();
  const s = shipments.find((x) => x.id === id)!;
  const cs = useMemo(() => [...checks.get(id)!].sort((a, b) => RANK[a.status] - RANK[b.status]), [checks, id]);
  const st = status.get(id)!;
  const sup = supplierById(s.supplierId);
  const firstFail = cs.find((c) => c.status === "fail" || c.status === "warn");
  const [sel, setSel] = useState<string | undefined>(firstFail?.id);
  const selected = cs.find((c) => c.id === sel);
  const [drawer, setDrawer] = useState<"chase" | "claim" | null>(null);

  const refTypes = [...new Set(selected?.refs.map((r) => r.docType) ?? [])];
  const missingCert = selected?.kind === "documents" && selected.status === "fail";
  const defaults: [DocType, DocType] = missingCert
    ? ["INVOICE", "CERTIFICATE"]
    : [refTypes[0] ?? "INVOICE", refTypes[1] ?? (refTypes[0] === "INVOICE" ? "PO" : docOf(s, "PACKING_LIST") ? "PACKING_LIST" : "BL")];
  const [override, setOverride] = useState<Record<string, [DocType, DocType]>>({});
  const panes = override[sel ?? "-"] ?? defaults;
  const hitsFor = (t: DocType) => new Set(selected?.refs.filter((r) => r.docType === t).map((r) => r.field) ?? []);

  const fails = cs.filter((c) => c.status === "fail");
  const claimable = fails.some((c) => (c.kind === "price" || c.kind === "quantity") && c.eur > 0);
  const claimed = claims.some((c) => c.shipmentId === id);
  const chased = chases.some((c) => c.shipmentId === id && c.status === "waiting");
  const canBook = st === "matched";
  const days = daysBetween(config.today, s.eta);

  const log = [
    ...s.docs.filter((d) => d.type !== "PO").map((d) => ({ t: d.received, text: `${label(d.type)} ${d.number} ${d.type === "GOODS_RECEIPT" ? "imported from the WMS" : `read by AI from ${d.from === "Carrier" ? "carrier email" : "supplier email"} · ${Math.round(d.confidence * 100)}% confidence`}` })),
    ...cs.filter((c) => c.status === "fail" && c.foundOn).map((c) => ({ t: c.foundOn!, text: `Rules engine flagged: ${c.title}` })),
  ].sort((a, b) => b.t.localeCompare(a.t));

  return (
    <div className="page">
      <div>
        <button className="back" onClick={() => go({ name: "shipments" })}><ArrowLeft size={15} /> Shipments</button>
        <div className="file-head">
          <div>
            <h1>PO {s.poNumber} <StatusBadge status={st} /></h1>
            <div className="file-meta">
              <span><b>{sup.name}</b></span>
              <span>Container <b className="num">{s.containerNo}</b></span>
              <span>{s.productGroup} · buyer {s.buyer}</span>
              <span>ETA <b>{day(s.eta)}</b> {days > 0 ? `(in ${days} days)` : ""}</span>
            </div>
          </div>
          <div className="file-actions">
            {fails.length > 0 && <button className="btn" onClick={() => setDrawer("chase")} disabled={chased}><Mail size={15} /> {chased ? "Chase sent" : "Chase supplier"}</button>}
            {claimable && <button className="btn" onClick={() => setDrawer("claim")} disabled={claimed}><Gavel size={15} /> {claimed ? "Claim sent" : "Draft claim"}</button>}
            <button className="btn money" disabled={!canBook} onClick={() => { book(id); notify(`PO ${s.poNumber} booked in the ERP. Invoice released for payment.`); }}
              title={canBook ? "" : st === "booked" ? "Already booked" : "Books once the goods are received and every check passes"}>
              <BookCheck size={15} /> {st === "booked" ? "Booked" : "Book in ERP"}
            </button>
          </div>
        </div>
      </div>

      <section className="panel voyage"><Voyage s={s} checks={cs} /></section>

      <div className="file-grid">
        <section className="panel">
          <div className="panel-head"><h2>Checks</h2>
            <span className="hint">{fails.length ? `${fails.length} to resolve · ${eur(atStake(cs))} at stake` : "Nothing to resolve"}</span></div>
          <div className="checks" style={{ marginTop: 8 }}>
            {cs.map((c) => (
              <div key={c.id} className={`check${sel === c.id ? " on" : ""}`}>
                <CheckIcon status={c.status} />
                <div>
                  <button className="check-main" aria-pressed={sel === c.id} onClick={() => setSel(c.id)}>
                    <span className="check-title">{c.title}</span>
                    <span className="check-detail">{c.status === "accepted" ? `Accepted by you. ${c.detail}` : c.detail}</span>
                  </button>
                  {(c.status === "fail" || c.status === "warn") && sel === c.id && (
                    <div className="check-foot">
                      {c.eur > 0 && <span className="check-eur">{eur(c.eur)}</span>}
                      {c.status === "fail" && c.kind !== "documents" && (
                        <button className="btn sm" onClick={() => { accept(id, c.id); notify("Difference accepted and logged with your name."); }}>Accept difference</button>
                      )}
                      {c.status === "warn" && <span className="small muted">Shared with buyer {s.buyer} for the next negotiation</span>}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="why"><ShieldCheck size={14} aria-hidden /> AI reads the documents. Rules you control make every decision, and each one is logged.</div>
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Documents side by side</h2>
            <span className="hint">{selected && selected.refs.length ? "Highlighted fields are the ones this check compares" : "Pick a check to see the fields it compares"}</span></div>
          <div className="compare" style={{ marginTop: 14 }}>
            {panes.map((t, side) => {
              const doc = docOf(s, t);
              return (
                <div key={side}>
                  <div className="pane-tabs" role="tablist" aria-label={side ? "Right document" : "Left document"}>
                    {PANE_TYPES.filter((pt) => docOf(s, pt) || pt === t).map((pt) => (
                      <button key={pt} role="tab" aria-selected={pt === t}
                        onClick={() => setOverride((o) => ({ ...o, [sel ?? "-"]: (side ? [panes[0], pt] : [pt, panes[1]]) as [DocType, DocType] }))}>
                        {SHORT[pt]}
                      </button>
                    ))}
                  </div>
                  {doc ? <DocumentPaper doc={doc} s={s} hits={hitsFor(t)} /> : (
                    <div className="paper-empty"><div><FileWarning size={28} aria-hidden /><p style={{ marginTop: 8, fontWeight: 600, color: "var(--ink)" }}>{label(t)} not received</p>
                      <p style={{ fontSize: 12.5, marginTop: 4 }}>{t === "CERTIFICATE" ? s.requiredCerts.join(", ") + " is required for these products." : "Needed to finish the checks."}</p>
                      {!chased && <button className="btn primary sm" style={{ marginTop: 12 }} onClick={() => setDrawer("chase")}><Mail size={14} /> Ask {sup.short} for it</button>}</div></div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <section className="panel log">
        <div className="panel-head"><h2>Audit trail</h2><span className="hint">Every read, decision and message, with a timestamp</span></div>
        <div className="panel-body"><ul>{log.map((l, i) => <li key={i}><time>{day(l.t)} 2026</time><span>{l.text}</span></li>)}</ul></div>
      </section>

      {drawer === "chase" && <ChaseDrawer s={s} onClose={() => setDrawer(null)} />}
      {drawer === "claim" && <ClaimDrawer s={s} onClose={() => setDrawer(null)} />}
    </div>
  );
}
