import type { Product } from "../sales/types";

export type Buyer = "Sanne Bakker" | "Joris Visser" | "Mila de Groot" | "Thijs Mulder";
export type Country = "DE" | "AT" | "FR" | "BE" | "NL" | "PL" | "UK";

// One product as the planner sees it: the shared product record plus planning data from the ERP export.
export interface PlanItem extends Product {
  buyer: Buyer;
  supplierId: string;
  cbmCtn: number; // volume of one carton, m³
  moq: number; // supplier minimum order, units
  history: number[]; // units sold per week, oldest first, 104 weeks ending last week
  stockout: number[]; // weeks (history index) the item was sold out
  lost: Record<number, number>; // history index → units asked for in the sales inbox while sold out
  bulk: Record<number, number>; // history index → one-off bulk order units, left out of the forecast
  lots: { on: string; qty: number }[]; // receipts still in stock (sums to onHand)
  launched?: number; // history index of the first week on sale (new items)
  lookalike?: string; // sku whose seasonal pattern a new item borrows
  // Seasonal range only
  countries?: Partial<Record<Country, { plan: number; sold: number }>>; // share of the season plan and of sales so far
  lastYear?: { customerId: string; qty: number }[]; // customers who bought it last season
}

export interface OpenPo { po: string; sku: string; qty: number; ready: string; shipped: false }

export interface Arrival { id: string; label: string; qty: number; ready: string; ship?: string; risk?: string[]; po?: boolean }

export interface Adjustment { sku: string; by: Buyer; on: string; pct: number; why: string; withPct: number; withoutPct: number }

export type Health = "healthy" | "slow" | "dead" | "season";

export interface MarkdownOption { key: string; label: string; revenue: number; leftover: number; holding: number; net: number; sold: number; cash13: number }

export interface Plan {
  item: PlanItem;
  cost: number; // landed cost per unit
  costSource: string;
  price: number; // average selling price
  cls: "A" | "B" | "C";
  demand: number[]; // cleaned demand per history week
  index: number[]; // seasonal index, 52 weeks
  level: number;
  forecast: number[]; // per week from this week, 52 weeks
  adjPct: number;
  accuracy: number | null; // last 13 weeks, as a share
  naive: number | null; // "same weeks last year", same weeks
  sigma: number; // weekly forecast error (units)
  leadWeeks: number;
  leadParts: { production: number; sailing: number; port: number };
  safety: number;
  reserved: number; // open customer orders
  arrivals: Arrival[];
  position: number; // on hand + on order − reserved
  rop: number;
  target: number;
  orderBy: number | null; // week index when it must be ordered (0 = now), null = not within the horizon
  reorderQty: number;
  free: number[]; // projected free stock at the end of each week
  short: number[]; // new demand that cannot be served, per week
  stock: number[]; // projected stock after open orders, end of each week
  shortUnits13: number;
  coverWeeks: number | null;
  value: number; // stock on hand at landed cost
  ageDays: number; // weighted average age of stock on hand
  oldestDays: number;
  holdingYear: number;
  health: Health;
}

export type ActionKind = "reorder" | "postpone" | "markdown" | "clear" | "push" | "fill";

export interface PlanAction {
  id: string;
  kind: ActionKind;
  buyer: Buyer;
  sku?: string;
  supplierId?: string;
  title: string;
  detail: string;
  eur: number;
  eurLabel: string;
  cash?: string; // working-capital effect in words
  po?: string;
  weeks?: number;
  push?: { countries: string[]; customers: { customerId: string; qty: number }[] };
}

export interface SeasonRow {
  plan: Plan;
  bought: number;
  sold: number;
  soldPct: number;
  planPct: number; // planned sell-through by today
  projected: number; // units sold by the end of the season
  leftover: number;
  atRisk: number; // leftover × landed cost
  late: { qty: number; label: string; ready: string }[]; // supply landing after the season
  countries: { c: Country; plan: number; sold: number; ratio: number }[];
}
