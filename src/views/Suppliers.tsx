import { Topbar } from "../App";
import { useDesk } from "../store";
import { suppliers } from "../data/suppliers";
import { resolvedCatches } from "../data/history";
import { eur0 } from "../engine/format";

export function Suppliers() {
  const { shipments, checks } = useDesk();
  const rows = suppliers.map((sup) => {
    const mine = shipments.filter((s) => s.supplierId === sup.id);
    const cs = mine.flatMap((s) => checks.get(s.id)!);
    const n = (k: string[]) => cs.filter((c) => (c.status === "fail" || c.status === "warn" || c.status === "accepted") && k.includes(c.kind)).length;
    const price = n(["price", "priceCreep", "totals"]), qty = n(["quantity"]), docs = n(["documents", "identity", "weight"]), dup = n(["duplicate"]);
    const hist = resolvedCatches.filter((r) => r.supplier === sup.short);
    const caught = cs.filter((c) => c.status === "fail").reduce((a, c) => a + c.eur, 0) + hist.reduce((a, r) => a + r.eur, 0);
    const problems = price + qty + docs + dup + hist.length;
    const rate = problems / Math.max(1, mine.length + hist.length);
    const grade = rate < 0.25 ? "A" : rate < 0.6 ? "B" : rate < 1 ? "C" : "D";
    return { sup, count: mine.length, price, qty, docs, dup, caught, grade };
  }).sort((a, b) => a.grade.localeCompare(b.grade) * -1 || b.caught - a.caught);

  return (
    <>
      <Topbar title="Supplier scorecard" sub="Built automatically from every match. Facts for the buyer's next negotiation." />
      <div className="page">
        <section className="panel">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Grade</th><th>Supplier</th><th className="r">Shipments</th><th className="r">Price issues</th><th className="r">Quantity issues</th><th className="r">Document issues</th><th className="r">Duplicates</th><th className="r">Value caught</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.sup.id}>
                    <td><span className={`grade ${r.grade}`}>{r.grade}</span></td>
                    <td><div className="strong">{r.sup.name}</div><div className="small">{r.sup.city} · {r.sup.email}</div></td>
                    <td className="r">{r.count}</td><td className="r">{r.price || "—"}</td><td className="r">{r.qty || "—"}</td>
                    <td className="r">{r.docs || "—"}</td><td className="r">{r.dup || "—"}</td>
                    <td className="r strong">{r.caught ? eur0(r.caught) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 12.5, padding: "12px 20px 16px" }}>Grade = problems per shipment over the last 90 days. A: under 0.25 · B: under 0.6 · C: under 1 · D: 1 or more.</p>
        </section>
      </div>
    </>
  );
}
