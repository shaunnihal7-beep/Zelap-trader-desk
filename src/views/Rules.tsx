import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { Topbar } from "../App";
import { useDesk } from "../store";
import { suppliers, supplierById } from "../data/suppliers";
import { parseRule, runChecks } from "../engine/checks";
import { eur0 } from "../engine/format";
import type { Rule } from "../types";

const EXAMPLES = [
  "Accept price differences up to 4% for Ningbo Homeware",
  "Accept price differences up to 1% for Ningbo Homeware, but always flag anything over €500 in total",
  "Accept quantity differences up to 1% for all suppliers",
];

export function Rules() {
  const { rules, setRules, shipments, notify } = useDesk();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof parseRule> | null>(null);

  // Which open problems would this rule clear, if approved?
  const impact = useMemo(() => {
    if (!preview || "error" in preview) return null;
    const next: Rule[] = [...rules, { ...preview, id: "preview", active: true }];
    let cleared = 0, eur = 0;
    for (const s of shipments.filter((x) => !x.booked)) {
      const before = runChecks(s, rules, shipments).filter((c) => c.status === "fail");
      const after = new Set(runChecks(s, next, shipments).filter((c) => c.status === "fail").map((c) => c.id));
      for (const c of before) if (!after.has(c.id)) { cleared++; eur += c.eur; }
    }
    return { cleared, eur };
  }, [preview, rules, shipments]);

  const approve = () => {
    if (!preview || "error" in preview) return;
    setRules((r) => [...r, { ...preview, id: `R${r.length + 1}`, active: true }]);
    notify("Rule approved. Every open shipment was checked again.");
    setText(""); setPreview(null);
  };

  return (
    <>
      <Topbar title="Rules" sub="Your team writes the rules in plain language. No IT needed. The rules engine applies them exactly." />
      <div className="page">
        <div className="grid-2 even">
          <section className="panel composer">
            <div className="panel-head"><h2>New rule</h2></div>
            <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label htmlFor="rule" className="muted" style={{ fontSize: 13 }}>Write it the way you would explain it to a colleague</label>
              <textarea id="rule" value={text} onChange={(e) => { setText(e.target.value); setPreview(null); }}
                placeholder="Accept price differences up to 2% for KitchenCraft" />
              <div className="examples">{EXAMPLES.map((e) => <button key={e} onClick={() => { setText(e); setPreview(null); }}>{e}</button>)}</div>
              <div><button className="btn primary" onClick={() => setPreview(parseRule(text, suppliers))}>Turn into a rule</button></div>

              {preview && "error" in preview && <div className="error" role="alert">{preview.error}</div>}
              {preview && !("error" in preview) && (
                <>
                  <div className="compiled">
                    <div><span className="kw">IF</span> supplier = {preview.supplierId ? supplierById(preview.supplierId).short : "any supplier"}</div>
                    <div><span className="kw">AND</span> |invoice {preview.kind} − {preview.kind === "price" ? "PO price" : "counted quantity"}| ≤ {preview.tolerancePct}%</div>
                    {preview.maxEur !== null && <div><span className="kw">AND</span> money at stake ≤ {eur0(preview.maxEur)}</div>}
                    <div><span className="kw">THEN</span> accept automatically</div>
                    <div><span className="kw">ELSE</span> send to a person</div>
                  </div>
                  {impact && <div className="impact">{impact.cleared ? `This would clear ${impact.cleared} open problem${impact.cleared > 1 ? "s" : ""} worth ${eur0(impact.eur)}. Check that's what you intend.` : "This doesn't change any open problem today."}</div>}
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn money" onClick={approve}><Check size={15} /> Approve rule</button>
                    <button className="btn" onClick={() => setPreview(null)}>Edit</button>
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head"><h2>Active rules</h2><span className="hint">A supplier rule overrides the all-suppliers rule</span></div>
            <div className="panel-body table-wrap">
              <table>
                <thead><tr><th>Rule</th><th>Applies to</th><th className="r">On</th></tr></thead>
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <td>{r.text}<div className="small">{r.kind === "price" ? "Price" : "Quantity"} tolerance {r.tolerancePct}%{r.maxEur !== null ? `, cap ${eur0(r.maxEur)}` : ""}</div></td>
                      <td>{r.supplierId ? supplierById(r.supplierId).short : "All suppliers"}</td>
                      <td className="r">
                        <button className="switch" role="switch" aria-checked={r.active} aria-label={`${r.active ? "Turn off" : "Turn on"}: ${r.text}`}
                          onClick={() => setRules((rs) => rs.map((x) => (x.id === r.id ? { ...x, active: !x.active } : x)))} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted" style={{ fontSize: 12.5, marginTop: 14 }}>Together these rules are a written record of how purchasing works today, ready to carry into the new ERP.</p>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
