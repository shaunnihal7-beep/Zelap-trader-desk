// Synthetic history for the value dashboard (labelled as demo data in the UI).
import type { Chase, Rule } from "../types";

export const touchlessByWeek = [31, 34, 38, 41, 43, 47, 51, 53, 56, 59, 61, 64].map((v, i) => ({ week: `W${38 + i}`, value: v }));

export interface LedgerEntry { date: string; po: string; supplier: string; what: string; eur: number; outcome: string }

export const resolvedCatches: LedgerEntry[] = [
  { date: "2026-12-02", po: "4500-18677", supplier: "KitchenCraft", what: "Price above PO, 2 lines", eur: 1920, outcome: "Credit note received" },
  { date: "2026-12-01", po: "4500-18664", supplier: "Haiyang Tools", what: "6 cartons short at warehouse", eur: 846, outcome: "Claim accepted" },
  { date: "2026-11-29", po: "4500-18659", supplier: "Brightlite", what: "Duplicate invoice", eur: 12480, outcome: "Invoice withdrawn" },
  { date: "2026-11-27", po: "4500-18641", supplier: "Yiwu Festive", what: "Invoiced more than ordered", eur: 2232, outcome: "Corrected invoice" },
  { date: "2026-11-25", po: "4500-18633", supplier: "Ningbo Homeware", what: "Price above PO", eur: 655, outcome: "Credit note received" },
  { date: "2026-11-22", po: "4500-18620", supplier: "GreenLeaf Garden", what: "Line total doesn't add up", eur: 318, outcome: "Corrected invoice" },
  { date: "2026-11-19", po: "4500-18602", supplier: "KitchenCraft", what: "Missing food-contact declaration", eur: 0, outcome: "Received before arrival" },
];

export const monthCaught = { label: "December so far", previous: 18640, previousLabel: "November" };

export const initialRules: Rule[] = [
  { id: "R1", text: "Accept price differences up to 1% for all suppliers", kind: "price", supplierId: null, tolerancePct: 1, maxEur: null, active: true },
  { id: "R2", text: "Flag every quantity difference", kind: "quantity", supplierId: null, tolerancePct: 0, maxEur: null, active: true },
  { id: "R3", text: "Accept price differences up to 2% for Haiyang Tools", kind: "price", supplierId: "S6", tolerancePct: 2, maxEur: null, active: true },
];

export const initialChases: Chase[] = [
  { id: "C-311", shipmentId: "SH-1004", supplierId: "S3", asking: "Packing list for PO 4500-18759", sentAt: "2026-12-01T09:12", status: "waiting", lang: "ZH" },
  { id: "C-309", shipmentId: "SH-1003", supplierId: "S5", asking: "Food-contact declaration (EU 1935/2004) for PO 4500-18702", sentAt: "2026-11-28T14:40", status: "replied", lang: "ZH" },
  { id: "C-302", shipmentId: "SH-0991", supplierId: "S4", asking: "Corrected invoice, line 2 total", sentAt: "2026-11-21T10:05", status: "uploaded", lang: "EN" },
];
