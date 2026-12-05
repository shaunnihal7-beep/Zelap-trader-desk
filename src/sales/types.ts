import type { Shipment } from "../types";

export type Lang = "DE" | "FR" | "NL" | "PL" | "EN";

export interface Product {
  sku: string;
  name: string;
  group: string;
  perCtn: number;
  onHand: number; // free stock at the DC
  listPrice: number;
  buyPrice?: number; // only for items with no supplier invoice in the inbound desk
  ean: string;
  keywords: string; // how customers name it, in every desk language
  substitutes?: string[];
  season?: "christmas";
}

export interface Alias { sku: string; on: string; by: string }

export interface Customer {
  id: string;
  name: string;
  short: string;
  city: string;
  country: string;
  lang: Lang;
  contact: string;
  email: string;
  desk: string;
  discountPct: number;
  creditLimit: number;
  openBalance: number;
  overdueDays: number; // oldest unpaid invoice
  transitDays: number; // working days from the DC to the customer
  autopilot: boolean;
  autopilotMaxEur: number;
  aliases: Record<string, Alias>; // customer memory: their code or wording → our article
  history: { date: string; eur: number }[];
}

// One order line as the AI read it from the message.
export interface RawLine {
  text: string;
  code?: string;
  qty: number;
  price?: number;
  readConf: number;
  src?: string; // exact text in the email body, for highlighting
}

export type Purpose = "order" | "status" | "quote";

export interface Message {
  id: string;
  customerId: string;
  receivedAt: string; // ISO date-time
  from: string;
  subject: string;
  purpose: Purpose;
  channel: "email" | "excel" | "photo";
  body: string;
  bodyEn: string;
  attachment?: { name: string; size: string };
  ref?: string;
  requested?: string; // requested delivery date
  lines: RawLine[];
  autoSo?: string; // order number used if the autopilot lane books it
}

export interface OrderLine { sku: string; qty: number; price: number }

export interface BookedOrder {
  id: string;
  customerId: string;
  ref: string;
  bookedOn: string;
  lines: OrderLine[];
  split?: boolean;
}

// Supply the engine can promise from: free stock, or one item on one container.
export interface Batch {
  id: string; // "stock" or the shipment id
  sku: string;
  qty: number;
  ready: string; // date it is free to ship from the DC
  ship?: Shipment;
  note?: string;
  risks: string[]; // open inbound-desk problems that put this supply at risk
}

export interface Segment { batch: Batch; qty: number }
export interface Allocated { segs: Segment[]; short: number }

export type MatchSource = "memory" | "ean" | "article" | "search" | "none";
export interface Match { sku: string | null; source: MatchSource; conf: number; alternatives: string[] }

export interface LineEdit { qty?: number; sku?: string; price?: number; confirmed?: boolean; priceAccepted?: boolean }
export interface OrderFlags { split?: boolean; released?: boolean }

export type Action =
  | { type: "confirm"; line: number }
  | { type: "pick"; line: number; sku: string }
  | { type: "qty"; line: number; qty: number }
  | { type: "price"; line: number; price: number }
  | { type: "acceptPrice"; line: number }
  | { type: "substitute"; line: number; sku: string }
  | { type: "split" }
  | { type: "release" }
  | { type: "duplicate"; so: string };

export interface Fix { label: string; action: Action; tone?: "primary" | "money" }

export interface SalesCheck {
  id: string;
  line?: number;
  status: "pass" | "fail" | "warn" | "accepted";
  title: string;
  detail: string;
  eur: number;
  fixes: Fix[];
}

export interface DraftLine {
  i: number;
  raw: RawLine;
  match: Match;
  sku: string | null;
  product?: Product;
  conf: number;
  qty: number;
  price: number;
  agreed: number;
  volume: boolean;
  substituteFor?: string;
  rounded: boolean;
  segs: Segment[];
  short: number;
  delivery: string | null;
}

export interface Draft {
  lines: DraftLine[];
  checks: SalesCheck[];
  total: number;
  margin: number | null;
  complete: string | null;
  plan: { date: string; lines: number }[];
  status: "needs-attention" | "ready";
}
