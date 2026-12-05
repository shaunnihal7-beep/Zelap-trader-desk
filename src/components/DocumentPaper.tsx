// Renders a document as the paper it came on, with the fields a check points at highlighted.
import type { ReactNode } from "react";
import type { Doc, Shipment } from "../types";
import { config } from "../config";
import { supplierById } from "../data/suppliers";
import { day, eur, num } from "../engine/format";

const TITLES: Record<Doc["type"], string> = {
  PO: "PURCHASE ORDER", INVOICE: "COMMERCIAL INVOICE", PACKING_LIST: "PACKING LIST", BL: "BILL OF LADING",
  CERTIFICATE: "TEST REPORT", GOODS_RECEIPT: "GOODS RECEIPT",
};

export function DocumentPaper({ doc, s, hits }: { doc: Doc; s: Shipment; hits: Set<string> }) {
  const sup = supplierById(s.supplierId);
  const H = (field: string, v: ReactNode) => (hits.has(field) ? <mark className="hit">{v}</mark> : v);
  const priced = doc.type === "PO" || doc.type === "INVOICE";
  const fromName = doc.type === "PO" ? config.clientName : doc.type === "GOODS_RECEIPT" ? doc.from : doc.type === "BL" ? "Ocean carrier" : sup.name;
  const fromSub = doc.type === "PO" ? "Purchasing, Amsterdam" : doc.type === "GOODS_RECEIPT" ? "Warehouse count" : doc.type === "BL" ? `Shipper: ${sup.name}` : `${sup.city}, China`;

  return (
    <div className="paper">
      <div className="paper-top">
        <div className="paper-from"><b>{fromName}</b>{fromSub}</div>
        <div className="paper-title"><b>{TITLES[doc.type]}</b>No. {H("number", doc.number)}<br />{day(doc.issued)} 2026</div>
      </div>

      <dl className="paper-kv">
        {doc.type !== "PO" && doc.type !== "GOODS_RECEIPT" && <><dt>Our PO</dt><dd>{s.poNumber}</dd></>}
        {doc.type === "PO" && <><dt>Supplier</dt><dd>{sup.name}</dd></>}
        {doc.type === "BL" && <><dt>Consignee</dt><dd>{config.clientName}</dd><dt>Vessel</dt><dd>{s.vessel}</dd>
          <dt>Port of loading</dt><dd>{s.originPort}</dd><dt>Port of discharge</dt><dd>{config.port}</dd></>}
        {doc.containerNo && <><dt>Container</dt><dd>{H("containerNo", doc.containerNo)}</dd></>}
        {doc.sealNo && <><dt>Seal</dt><dd>{doc.sealNo}</dd></>}
        {doc.grossKg !== undefined && <><dt>Gross weight</dt><dd>{H("grossKg", `${num(doc.grossKg)} kg`)}</dd></>}
        {doc.type === "CERTIFICATE" && <><dt>Standard</dt><dd>{doc.certType}</dd><dt>Result</dt><dd>Pass</dd></>}
        {doc.type === "GOODS_RECEIPT" && <><dt>PO</dt><dd>{s.poNumber}</dd><dt>Container</dt><dd>{s.containerNo}</dd></>}
      </dl>

      {doc.type === "BL" && <p style={{ fontSize: 11 }}>Description of goods: {s.productGroup.toLowerCase()}, said to contain cartons as per packing list.</p>}
      {doc.type === "CERTIFICATE" && <p style={{ fontSize: 11 }}>Samples from this production lot were tested and meet the requirements of {doc.certType}.</p>}

      {doc.lines.length > 0 && (
        <table>
          <thead><tr><th>Item</th><th className="r">Qty</th>{doc.type === "PACKING_LIST" && <th className="r">Ctns</th>}{priced && <th className="r">Unit</th>}{priced && <th className="r">Amount</th>}</tr></thead>
          <tbody>
            {doc.lines.map((l, i) => (
              <tr key={l.sku}>
                <td><b>{doc.type === "PO" || doc.type === "GOODS_RECEIPT" ? l.sku : l.supplierCode}</b><br />{l.description}</td>
                <td className="r">{H(`line:${i}:qty`, num(l.qty))}</td>
                {doc.type === "PACKING_LIST" && <td className="r">{l.cartons}</td>}
                {priced && <td className="r">{H(`line:${i}:unitPrice`, eur(l.unitPrice ?? 0))}</td>}
                {priced && <td className="r">{eur(l.qty * (l.unitPrice ?? 0))}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {doc.total !== undefined && <div className="tot"><span>Total EUR</span><span>{H("total", eur(doc.total))}</span></div>}
      {doc.confidence < 1 && <span className="stamp">Read by AI · {Math.round(doc.confidence * 100)}% confidence</span>}
    </div>
  );
}
