import { useEffect, useState, type ReactNode } from "react";
import { FileCheck2, Link2, Send, X } from "lucide-react";
import type { Shipment } from "../types";
import { useDesk } from "../store";
import { config } from "../config";
import { supplierById } from "../data/suppliers";
import { chaseDraft, claimLines } from "../engine/drafts";
import { docOf } from "../engine/checks";
import { day, eur } from "../engine/format";

export function Drawer({ title, onClose, children, foot }: { title: string; onClose: () => void; children: ReactNode; foot: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={title}>
        <div className="drawer-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="drawer-body">{children}</div>
        <div className="drawer-foot">{foot}</div>
      </aside>
    </>
  );
}

export function ChaseDrawer({ s, onClose }: { s: Shipment; onClose: () => void }) {
  const { checks, addChase, notify } = useDesk();
  const sup = supplierById(s.supplierId);
  const [zh, setZh] = useState(sup.lang === "ZH");
  const d = chaseDraft(s, checks.get(s.id)!, zh);
  const send = () => {
    addChase({ id: `C-${Date.now() % 1000}`, shipmentId: s.id, supplierId: s.supplierId, asking: `${d.count} correction${d.count > 1 ? "s" : ""} for PO ${s.poNumber}`,
      sentAt: `${config.today}T${new Date().toTimeString().slice(0, 5)}`, status: "waiting", lang: zh ? "ZH" : "EN" });
    notify(`Chase sent to ${sup.short}. Replies will be read back into this file.`);
    onClose();
  };
  return (
    <Drawer title="Chase supplier" onClose={onClose}
      foot={<><span className="muted" style={{ marginRight: "auto", fontSize: 12.5 }}>Drafted from {d.count} open problem{d.count === 1 ? "" : "s"}</span>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={send} disabled={!d.count}><Send size={15} /> Approve and send</button></>}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span className="muted" style={{ fontSize: 13 }}>Language</span>
        <div className="seg" role="group" aria-label="Email language">
          <button aria-pressed={!zh} onClick={() => setZh(false)}>English</button>
          <button aria-pressed={zh} onClick={() => setZh(true)}>中文</button>
        </div>
        <span className="muted" style={{ fontSize: 12.5 }}>{sup.short} usually replies in {sup.lang === "ZH" ? "Chinese" : "English"}</span>
      </div>
      <div className="mail">
        <div className="mail-row"><span>To</span><span>{d.to}</span></div>
        <div className="mail-row"><span>Subject</span><span>{d.subject}</span></div>
        <div className="mail-body" lang={zh ? "zh" : "en"}>{d.body}</div>
      </div>
      <div className="upload-link"><Link2 size={15} /> {d.link}</div>
      <p className="muted" style={{ fontSize: 12.5 }}>The supplier uploads through this link without an account. Files land straight in this shipment file and are checked again automatically.</p>
    </Drawer>
  );
}

export function ClaimDrawer({ s, onClose }: { s: Shipment; onClose: () => void }) {
  const { checks, addClaim, notify } = useDesk();
  const sup = supplierById(s.supplierId);
  const lines = claimLines(s, checks.get(s.id)!);
  const total = lines.reduce((a, l) => a + l.eur, 0);
  const gr = docOf(s, "GOODS_RECEIPT");
  const evidence = [
    `Purchase order ${s.poNumber}`,
    `Commercial invoice ${docOf(s, "INVOICE")?.number}`,
    gr ? `Warehouse count ${gr.number}, ${day(gr.received)}, ${config.warehouse}` : `Packing list ${docOf(s, "PACKING_LIST")?.number}`,
    ...(gr ? [`Photos of the delivered pallets (4)`] : []),
  ];
  const send = () => {
    addClaim({ shipmentId: s.id, eur: total, on: config.today });
    notify(`Claim of ${eur(total)} sent to ${sup.short} with ${evidence.length} pieces of evidence.`);
    onClose();
  };
  return (
    <Drawer title="Claim pack" onClose={onClose}
      foot={<><button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn money" onClick={send} disabled={!lines.length}><Send size={15} /> Send claim for {eur(total)}</button></>}>
      <p style={{ fontSize: 13.5 }}>Debit note to <b>{sup.name}</b> for PO {s.poNumber}. {gr ? "Based on what arrived at the warehouse." : "Raised before arrival, so it can be settled on this invoice."}</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Item</th><th>Issue</th><th className="r">Amount</th></tr></thead>
          <tbody>{lines.map((l) => <tr key={l.id}><td>{l.item}</td><td>{l.issue}</td><td className="r">{eur(l.eur)}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="total-row"><span>Debit note total</span><span className="num">{eur(total)}</span></div>
      <h3 style={{ fontSize: 13.5, marginTop: 6 }}>Evidence attached</h3>
      <ul className="evidence">{evidence.map((e) => <li key={e}><FileCheck2 size={16} className="st-pass" aria-hidden /> {e}</li>)}</ul>
    </Drawer>
  );
}
