export type DocType = "PO" | "INVOICE" | "PACKING_LIST" | "BL" | "CERTIFICATE" | "GOODS_RECEIPT";

export interface DocLine {
  sku: string;
  supplierCode?: string;
  description: string;
  qty: number;
  unitPrice?: number;
  cartons?: number;
}

export interface Doc {
  id: string;
  type: DocType;
  number: string;
  issued: string; // ISO date
  received: string; // ISO date
  from: string;
  lines: DocLine[];
  containerNo?: string;
  sealNo?: string;
  grossKg?: number;
  total?: number; // as stated on the document
  certType?: string;
  confidence: number; // 0..1, average AI reading confidence
}

export interface Supplier {
  id: string;
  name: string;
  short: string;
  city: string;
  email: string;
  lang: "EN" | "ZH";
}

export interface Shipment {
  id: string;
  poNumber: string;
  supplierId: string;
  buyer: string;
  productGroup: string;
  containerNo: string;
  vessel: string;
  originPort: string;
  etd: string;
  eta: string;
  booked: boolean;
  requiredCerts: string[];
  docs: Doc[];
}

export type RuleKind = "price" | "quantity";

export interface Rule {
  id: string;
  text: string;
  kind: RuleKind;
  supplierId: string | null; // null = all suppliers
  tolerancePct: number;
  maxEur: number | null;
  active: boolean;
}

export type CheckKind =
  | "documents" | "price" | "quantity" | "totals" | "identity" | "weight" | "duplicate" | "priceCreep";

export type CheckStatus = "pass" | "fail" | "warn" | "pending" | "accepted";

export interface DocRef {
  docType: DocType;
  field: string; // "containerNo" | "grossKg" | "total" | "line:<i>:qty" | "line:<i>:unitPrice" | "doc"
}

export interface CheckResult {
  id: string; // stable per shipment, e.g. "price:KC-20417"
  kind: CheckKind;
  status: CheckStatus;
  title: string;
  detail: string;
  eur: number; // money at stake (0 when none)
  refs: DocRef[];
  foundOn?: string; // ISO date the problem became visible
}

export type ShipmentStatus = "docs-missing" | "needs-attention" | "at-sea" | "arriving" | "matched" | "booked";

export interface Chase {
  id: string;
  shipmentId: string;
  supplierId: string;
  asking: string;
  sentAt: string; // ISO date-time
  status: "waiting" | "replied" | "uploaded";
  lang: "EN" | "ZH";
}
