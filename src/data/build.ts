import type { Doc, DocLine, Shipment } from "../types";
import { config } from "../config";

export interface LineSpec { sku: string; code: string; desc: string; qty: number; price: number; perCtn: number }

export interface ShipmentSpec {
  id: string; po: string; supplier: string; supplierName: string; buyer: string; group: string;
  container: string; vessel: string; origin: string; etd: string; eta: string; booked?: boolean;
  lines: LineSpec[];
  kg: number;
  docsOn: string; // date the supplier documents arrived
  certs?: string[]; // required certificates
  certsReceived?: string[]; // defaults to all required
  inv?: { number: string; price?: Record<string, number>; qty?: Record<string, number>; total?: number; confidence?: number } | null;
  pl?: { qty?: Record<string, number>; container?: string; kg?: number } | null;
  bl?: { container?: string; kg?: number } | null;
  gr?: { on: string; qty?: Record<string, number> };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

// Turns a compact spec into a shipment with a full set of documents.
export function buildShipment(s: ShipmentSpec): Shipment {
  const base = (l: LineSpec): DocLine => ({ sku: l.sku, supplierCode: l.code, description: l.desc, qty: l.qty });
  const docs: Doc[] = [{
    id: `${s.id}-PO`, type: "PO", number: s.po, issued: s.etd.replace(/-\d\d$/, "-01"), received: s.etd.replace(/-\d\d$/, "-01"),
    from: config.clientName, confidence: 1,
    lines: s.lines.map((l) => ({ ...base(l), unitPrice: l.price })),
    total: r2(s.lines.reduce((a, l) => a + l.qty * l.price, 0)),
  }];
  if (s.inv !== null) {
    const inv = s.inv!;
    const lines = s.lines.map((l) => ({ ...base(l), qty: inv.qty?.[l.sku] ?? l.qty, unitPrice: inv.price?.[l.sku] ?? l.price }));
    docs.push({
      id: `${s.id}-INV`, type: "INVOICE", number: inv.number, issued: s.etd, received: s.docsOn, from: s.supplierName,
      lines, containerNo: s.container, confidence: inv.confidence ?? 0.97,
      total: inv.total ?? r2(lines.reduce((a, l) => a + l.qty * (l.unitPrice ?? 0), 0)),
    });
  }
  if (s.pl !== null) {
    const pl = s.pl ?? {};
    docs.push({
      id: `${s.id}-PL`, type: "PACKING_LIST", number: `PL-${s.po.slice(-5)}`, issued: s.etd, received: s.docsOn, from: s.supplierName,
      lines: s.lines.map((l) => { const qty = pl.qty?.[l.sku] ?? l.qty; return { ...base(l), qty, cartons: Math.ceil(qty / l.perCtn) }; }),
      containerNo: pl.container ?? s.container, grossKg: pl.kg ?? s.kg, confidence: 0.96,
    });
  }
  if (s.bl !== null) {
    const bl = s.bl ?? {};
    docs.push({
      id: `${s.id}-BL`, type: "BL", number: `${s.container.slice(0, 4)}${s.po.slice(-6)}`, issued: s.etd, received: s.docsOn,
      from: "Carrier", lines: [], containerNo: bl.container ?? s.container, sealNo: `SL${s.po.slice(-6)}`,
      grossKg: bl.kg ?? s.kg, confidence: 0.98,
    });
  }
  for (const cert of s.certsReceived ?? s.certs ?? []) {
    docs.push({ id: `${s.id}-CERT-${cert}`, type: "CERTIFICATE", number: `TR-${s.po.slice(-5)}-${cert.slice(0, 3).toUpperCase()}`,
      issued: s.etd, received: s.docsOn, from: "Test laboratory", lines: [], certType: cert, confidence: 0.99 });
  }
  if (s.gr) {
    docs.push({ id: `${s.id}-GR`, type: "GOODS_RECEIPT", number: `GR-${s.po.slice(-5)}`, issued: s.gr.on, received: s.gr.on,
      from: `WMS ${config.warehouse}`, confidence: 1,
      lines: s.lines.map((l) => ({ ...base(l), qty: s.gr!.qty?.[l.sku] ?? l.qty })) });
  }
  return {
    id: s.id, poNumber: s.po, supplierId: s.supplier, buyer: s.buyer, productGroup: s.group, containerNo: s.container,
    vessel: s.vessel, originPort: s.origin, etd: s.etd, eta: s.eta, booked: !!s.booked, requiredCerts: s.certs ?? [], docs,
  };
}
