// Live intake demo: an email with shipping documents arrives and is read, filed and checked in front of the audience.
import { useEffect, useMemo, useState } from "react";
import { Check, FileSpreadsheet, FileText, Play, RotateCcw, ScanText } from "lucide-react";
import { Topbar, useNav } from "../App";
import { useDesk } from "../store";
import { intakeShipment as s } from "../data/shipments";
import { supplierById } from "../data/suppliers";
import { daysBetween, docOf, runChecks } from "../engine/checks";
import { eur, num } from "../engine/format";
import { CheckIcon } from "../components/ui";
import { config } from "../config";

const sup = supplierById(s.supplierId);
const inv = docOf(s, "INVOICE")!, pl = docOf(s, "PACKING_LIST")!, bl = docOf(s, "BL")!, cert = docOf(s, "CERTIFICATE")!;

const ATTACH = [
  { file: `INV_${inv.number}.pdf`, size: "212 KB", type: "Commercial invoice", icon: FileText },
  { file: `PackingList_${s.poNumber}.xlsx`, size: "48 KB", type: "Packing list", icon: FileSpreadsheet },
  { file: `BL_draft_${bl.number}.pdf`, size: "396 KB", type: "Bill of lading", icon: FileText },
  { file: `EN71_report_${cert.number}.pdf`, size: "1.2 MB", type: "Certificate · EN 71", icon: FileText },
];

const FIELDS: { doc: string; k: string; v: string; c: number }[] = [
  { doc: "Commercial invoice", k: "Invoice number", v: inv.number, c: 0.99 },
  { doc: "Commercial invoice", k: "Our PO", v: s.poNumber, c: 0.99 },
  { doc: "Commercial invoice", k: inv.lines[0].supplierCode!, v: `${num(inv.lines[0].qty)} × ${eur(inv.lines[0].unitPrice!)}`, c: 0.98 },
  { doc: "Commercial invoice", k: inv.lines[1].supplierCode!, v: `${num(inv.lines[1].qty)} × ${eur(inv.lines[1].unitPrice!)}`, c: 0.98 },
  { doc: "Commercial invoice", k: "Total", v: eur(inv.total!), c: 0.99 },
  { doc: "Packing list", k: "Container", v: pl.containerNo!, c: 0.97 },
  { doc: "Packing list", k: pl.lines[0].supplierCode!, v: `${pl.lines[0].cartons} ctns · ${num(pl.lines[0].qty)}`, c: 0.96 },
  { doc: "Packing list", k: pl.lines[1].supplierCode!, v: `${pl.lines[1].cartons} ctns · ${num(pl.lines[1].qty)}`, c: 0.82 },
  { doc: "Packing list", k: "Gross weight", v: `${num(pl.grossKg!)} kg`, c: 0.97 },
  { doc: "Bill of lading", k: "B/L number", v: bl.number, c: 0.99 },
  { doc: "Bill of lading", k: "Vessel", v: s.vessel, c: 0.98 },
  { doc: "Bill of lading", k: "Container / seal", v: `${bl.containerNo} / ${bl.sealNo}`, c: 0.98 },
  { doc: "Bill of lading", k: "Gross weight", v: `${num(bl.grossKg!)} kg`, c: 0.97 },
  { doc: "Certificate · EN 71", k: "Standard", v: "EN 71-1, -2, -3", c: 0.99 },
  { doc: "Certificate · EN 71", k: "Result", v: "Pass", c: 0.99 },
];

const STAGES = [
  { name: "Collect", sub: "New email in the purchasing mailbox" },
  { name: "Sort", sub: "Identify each document" },
  { name: "Read", sub: "Extract every field, with confidence" },
  { name: "File", sub: "Match to the purchase order" },
  { name: "Check", sub: "Run the rules before the goods land" },
];

// Timeline in ticks of 140 ms.
const T_SORT = 5, T_READ = T_SORT + ATTACH.length * 2 + 1, T_FILE = T_READ + FIELDS.length + 2, T_CHECK = T_FILE + 6;

export function Intake() {
  const go = useNav();
  const { rules, shipments, addShipment } = useDesk();
  const [tick, setTick] = useState(-1);
  const checks = useMemo(() => runChecks(s, rules, [s, ...shipments.filter((x) => x.id !== s.id)]).sort((a, b) => (a.status === "fail" ? -1 : 0) - (b.status === "fail" ? -1 : 0)), [rules, shipments]);
  const T_DONE = T_CHECK + checks.length * 3 + 2;
  const running = tick >= 0 && tick < T_DONE;

  useEffect(() => {
    if (!running) return;
    const t = window.setTimeout(() => setTick((x) => x + 1), 140);
    return () => window.clearTimeout(t);
  }, [tick, running]);
  useEffect(() => { if (tick >= T_DONE) addShipment(s); }, [tick, T_DONE, addShipment]);

  const stage = tick < 0 ? -1 : tick < T_SORT ? 0 : tick < T_READ ? 1 : tick < T_FILE ? 2 : tick < T_CHECK ? 3 : tick < T_DONE ? 4 : 5;
  const sorted = Math.max(0, Math.floor((tick - T_SORT) / 2) + 1);
  const read = Math.max(0, tick - T_READ + 1);
  const checked = Math.max(0, Math.floor((tick - T_CHECK) / 3) + 1);
  const fails = checks.filter((c) => c.status === "fail");
  const stake = fails.reduce((a, c) => a + c.eur, 0);
  const ahead = daysBetween(config.today, s.eta);
  const docs = [...new Set(FIELDS.map((f) => f.doc))];

  return (
    <>
      <Topbar title="Live intake" sub="Watch a supplier's shipping documents arrive and get checked" />
      <div className="page">
        <div className="intake">
          <section className="panel">
            <ol className="stages">
              {STAGES.map((st, i) => (
                <li key={st.name} className={stage > i ? "done" : stage === i ? "now" : ""}>
                  <span className="dot">{stage > i && <Check size={13} strokeWidth={3} />}</span>
                  <div><b>{st.name}</b><span>{st.sub}</span></div>
                </li>
              ))}
            </ol>
            <div style={{ padding: "4px 18px 18px" }}>
              {tick < 0 && <button className="btn primary" style={{ width: "100%", justifyContent: "center" }} onClick={() => setTick(0)}><Play size={15} /> Process new email</button>}
              {stage === 5 && <button className="btn" style={{ width: "100%", justifyContent: "center" }} onClick={() => setTick(0)}><RotateCcw size={15} /> Run again</button>}
              {running && <p className="muted" style={{ fontSize: 12.5, textAlign: "center" }}>Working…</p>}
            </div>
          </section>

          <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
            <section className="panel email" style={{ opacity: tick < 0 ? 0.85 : 1 }}>
              <div className="email-head">
                <div className="avatar">YF</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{sup.name} <span className="muted" style={{ fontWeight: 400 }}>&lt;{sup.email}&gt;</span></div>
                  <div className="muted" style={{ fontSize: 13 }}>Shipping documents PO {s.poNumber} / {s.containerNo} · ETD {s.originPort} 1 Dec</div>
                </div>
                <span className="muted" style={{ marginLeft: "auto", fontSize: 12.5 }}>09:41</span>
              </div>
              <div className="attach">
                {ATTACH.map((a, i) => (
                  <div key={a.file} className={`att ${sorted > i ? "sorted" : ""}`}>
                    <a.icon size={20} className="muted" aria-hidden />
                    <div style={{ minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.file}</div><small>{a.size}</small></div>
                    {sorted > i && <span className="type">{a.type}</span>}
                  </div>
                ))}
              </div>
            </section>

            {stage >= 2 && (
              <section className="panel">
                <div className="panel-head"><h2><ScanText size={16} style={{ verticalAlign: -3, marginRight: 6 }} aria-hidden />Read by AI</h2>
                  <span className="hint">Fields below 90% confidence are checked against a second source before they are trusted</span></div>
                <div className="panel-body fields">
                  {docs.map((d) => (
                    <div className="field-card" key={d}>
                      <h3>{d}</h3>
                      {FIELDS.map((f, i) => ({ f, i })).filter(({ f, i }) => f.doc === d && i < read).map(({ f }) => (
                        <div className="field" key={f.k + f.v}>
                          <span className="k">{f.k}</span><span className="v">{f.v}</span>
                          <span className={`conf ${f.c < 0.9 ? "low" : ""}`} title={`${Math.round(f.c * 100)}% confidence`}><i style={{ width: `${f.c * 100}%` }} /></span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {stage >= 3 && (
              <section className="panel">
                <div className="panel-head"><h2>Filed to PO {s.poNumber}</h2>
                  <span className="hint">{s.productGroup} · buyer {s.buyer} · {s.vessel}, arriving {config.port} in {ahead} days</span></div>
                <div className="panel-body checks" style={{ padding: "6px 0 8px" }}>
                  {stage >= 4 && checks.slice(0, checked).map((c) => (
                    <div key={c.id} className="check" style={{ animation: "fade 260ms" }}>
                      <CheckIcon status={c.status} />
                      <span><span className="check-title" style={{ display: "block" }}>{c.title}</span><span className="check-detail" style={{ display: "block" }}>{c.detail}</span></span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {stage === 5 && (
              <div className="result" role="status">
                <div>
                  <h2>{fails.length ? `${fails.length} problems found ${ahead} days before arrival` : "All clear"}</h2>
                  <p>{fails.length ? `${eur(stake)} at stake. Chase drafted in Chinese for ${sup.short}. 0 minutes of typing.` : "Filed and waiting for the goods receipt."}</p>
                </div>
                <div className="end">
                  <button className="btn primary" onClick={() => go({ name: "file", id: s.id })}>Open shipment file</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
