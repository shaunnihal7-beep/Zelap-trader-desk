// Synthetic planning data: two years of weekly sales, stock receipts and open POs, as a nightly ERP export would give them.
// Items shared with the sales inbox use the same product record (name, stock, price), so all three tools agree.
import type { Product } from "../sales/types";
import { eanOf, products as salesProducts } from "../sales/data";
import type { Adjustment, Buyer, Country, OpenPo, PlanItem } from "./types";

// History week t = 0 is the week starting 2 Dec 2024; t = 103 is the week starting 23 Nov 2026 (last full week).
export const HISTORY_START = "2024-12-02";
export const WEEKS = 104;
const isoWeek = (t: number) => ((48 + t) % 52) + 1; // shortcut: 52-week years; fine for a 2-year demo history

const gauss = (w: number, mu: number, sd: number) => Math.exp(-(((w - mu) / sd) ** 2));
const PROFILES = {
  flat: () => 1,
  gift: (w: number) => (w >= 44 && w <= 50 ? 1.5 : w >= 40 ? 1.2 : w <= 4 ? 0.75 : 1),
  xmas: (w: number) => (w < 27 || w > 51 ? 0.02 : 0.15 + 1.85 * gauss(w, 41, 5.5)),
  advent: (w: number) => (w < 30 || w > 48 ? 0.01 : 0.1 + 1.9 * gauss(w, 40, 4)),
  summer: (w: number) => 0.2 + 2.2 * gauss(w, 17, 7),
  lights: (w: number) => 0.55 + 1.5 * gauss(w, 45, 4) + 0.3 * gauss(w, 24, 5),
};
type Profile = keyof typeof PROFILES;

// Deterministic noise per item.
function rng(seed: string) {
  let a = [...seed].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 2654435761) >>> 0, 1779033703);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Gen { base: number; prof: Profile; noise?: number; growth?: number; thisYear?: number; from?: number; until?: number }
function history(sku: string, g: Gen) {
  const r = rng(sku);
  return Array.from({ length: WEEKS }, (_, t) => {
    const n = 1 + (g.noise ?? 0.14) * (r() * 2 - 1);
    if ((g.from !== undefined && t < g.from) || (g.until !== undefined && t >= g.until)) return 0;
    const year = t >= 52 ? g.thisYear ?? 1 : 1;
    return Math.max(0, Math.round(g.base * PROFILES[g.prof](isoWeek(t)) * (g.growth ?? 1.06) ** (t / 52) * year * n));
  });
}

const BUYER: Record<string, Buyer> = { Cooking: "Sanne Bakker", Electronics: "Joris Visser", Christmas: "Mila de Groot", Garden: "Thijs Mulder", Tools: "Thijs Mulder" };

const X = (sku: string, name: string, group: string, perCtn: number, onHand: number, listPrice: number, extra: Partial<Product> = {}): Product =>
  ({ sku, name, group, perCtn, onHand, listPrice, ean: eanOf(sku), keywords: name.toLowerCase(), ...extra });

// Products the planner sees that the sales inbox demo does not use.
export const extraProducts: Product[] = [
  X("482-0877", "Non-stick frying pan 28 cm", "Cooking", 10, 4800, 14.95),
  X("482-0881", "Silicone kitchen utensil set, 5 pcs", "Cooking", 30, 2600, 5.49),
  X("482-0902", "Cast iron casserole 24 cm, enamelled", "Cooking", 4, 1496, 34.95),
  X("482-0915", "Kitchen knife set, 5 pcs, with block", "Cooking", 6, 2100, 19.95),
  X("482-0731", "Fondue set, 6 forks, ceramic", "Cooking", 6, 2400, 16.95, { buyPrice: 5.9 }),
  X("530-2241", "LED night light with sensor, 6-pack", "Electronics", 48, 2200, 4.25),
  X("530-2260", "Power bank 10,000 mAh, USB-C", "Electronics", 40, 1900, 16.95),
  X("530-2120", "Bluetooth speaker cube, 3 W", "Electronics", 40, 3600, 11.95, { buyPrice: 4.1 }),
  X("820-1162", "Claw hammer 16 oz, fibreglass", "Tools", 20, 2650, 7.95),
  X("710-3260", "Beach shelter tent, UV 50", "Garden", 10, 2800, 19.95, { buyPrice: 6.8 }),
  X("615-4430", "Artificial Christmas tree 180 cm, hinged", "Christmas", 1, 5200, 59.95, { season: "christmas" }),
  X("615-4451", "Metal lantern 30 cm with LED candle", "Christmas", 12, 52000, 12.95, { season: "christmas", buyPrice: 4.15 }),
  X("615-4463", "Christmas wreath 40 cm, pine cones", "Christmas", 8, 26000, 10.95, { season: "christmas", buyPrice: 3.6 }),
  X("615-4470", "Nutcracker 30 cm, painted wood", "Christmas", 12, 21000, 15.95, { season: "christmas", buyPrice: 5.2 }),
  X("615-4488", "LED Christmas village house", "Christmas", 16, 38000, 19.95, { season: "christmas", buyPrice: 6.4 }),
  X("615-4495", "Wooden advent calendar, 24 drawers", "Christmas", 6, 9000, 24.95, { season: "christmas", buyPrice: 7.9 }),
];

export const catalogue: Product[] = [...salesProducts, ...extraProducts];

const LT = (on: string, qty: number) => ({ on, qty });
type Spec = { s: string; cbm: number; moq: number; gen: Gen } & Partial<Pick<PlanItem, "stockout" | "lost" | "bulk" | "lots" | "launched" | "lookalike" | "countries" | "lastYear">> & { rec?: string };

const C = (plan: number, sold: number) => ({ plan, sold });
const SPECS: Record<string, Spec> = {
  // Cooking, dining & baking (Sanne Bakker)
  "482-1173": { s: "S1", cbm: 0.15, moq: 2000, gen: { base: 420, prof: "gift" }, rec: "2026-11-10" },
  "482-1190": { s: "S1", cbm: 0.05, moq: 4800, gen: { base: 760, prof: "gift" }, rec: "2026-11-10", bulk: { 95: 6000 } },
  "482-1204": { s: "S1", cbm: 0.05, moq: 2400, gen: { base: 250, prof: "gift" }, rec: "2026-11-10" },
  "482-1215": { s: "S1", cbm: 0.2, moq: 2400, gen: { base: 260, prof: "gift" }, rec: "2026-11-10" },
  "482-1222": { s: "S5", cbm: 0.08, moq: 1200, gen: { base: 150, prof: "gift", until: 98 }, rec: "2026-10-01",
    stockout: [98, 99, 100, 101, 102, 103], lost: { 98: 170, 99: 210, 100: 190, 101: 230, 102: 260, 103: 240 } },
  "482-1223": { s: "S5", cbm: 0.08, moq: 1200, gen: { base: 60, prof: "gift" }, rec: "2026-09-22" },
  "482-0877": { s: "S5", cbm: 0.12, moq: 1000, gen: { base: 150, prof: "gift" }, rec: "2026-08-25" },
  "482-0881": { s: "S5", cbm: 0.14, moq: 3000, gen: { base: 190, prof: "flat" }, rec: "2026-10-12" },
  "482-0902": { s: "S5", cbm: 0.08, moq: 600, gen: { base: 55, prof: "gift" }, lots: [LT("2026-12-02", 1196), LT("2026-06-18", 300)] },
  "482-0915": { s: "S5", cbm: 0.1, moq: 1200, gen: { base: 95, prof: "gift" }, rec: "2026-10-20" },
  "482-0731": { s: "S5", cbm: 0.09, moq: 1200, gen: { base: 28, prof: "gift", growth: 0.7 }, lots: [LT("2025-09-15", 2400)] },
  // Electronics (Joris Visser)
  "530-2210": { s: "S2", cbm: 0.11, moq: 2400, gen: { base: 520, prof: "lights" }, rec: "2026-10-28" },
  "530-2234": { s: "S2", cbm: 0.11, moq: 1200, gen: { base: 190, prof: "lights" }, rec: "2026-10-28" },
  "530-2241": { s: "S2", cbm: 0.3, moq: 4800, gen: { base: 650, prof: "flat" }, rec: "2026-10-05" },
  "530-2260": { s: "S2", cbm: 0.12, moq: 2000, gen: { base: 260, prof: "gift" }, rec: "2026-10-05" },
  "530-2120": { s: "S2", cbm: 0.08, moq: 2000, gen: { base: 160, prof: "flat", until: 78 }, lots: [LT("2025-11-20", 3600)] },
  // Christmas (Mila de Groot): the season range
  "615-4402": { s: "S3", cbm: 0.12, moq: 4800, gen: { base: 2600, prof: "xmas", thisYear: 1.15 }, rec: "2026-10-14",
    countries: { DE: C(0.3, 0.31), AT: C(0.06, 0.06), FR: C(0.2, 0.21), BE: C(0.06, 0.06), NL: C(0.12, 0.12), PL: C(0.12, 0.13), UK: C(0.14, 0.11) } },
  "615-4417": { s: "S3", cbm: 0.18, moq: 6000, gen: { base: 3000, prof: "xmas", thisYear: 1.1 }, rec: "2026-10-14",
    countries: { DE: C(0.28, 0.29), AT: C(0.06, 0.06), FR: C(0.2, 0.22), BE: C(0.07, 0.07), NL: C(0.13, 0.13), PL: C(0.12, 0.12), UK: C(0.14, 0.11) } },
  "615-4430": { s: "S3", cbm: 0.055, moq: 600, gen: { base: 420, prof: "xmas", thisYear: 0.78 }, rec: "2026-09-29",
    countries: { DE: C(0.32, 0.36), AT: C(0.07, 0.08), FR: C(0.16, 0.11), BE: C(0.06, 0.05), NL: C(0.13, 0.15), PL: C(0.12, 0.15), UK: C(0.14, 0.1) },
    lastYear: [{ customerId: "C1", qty: 240 }, { customerId: "C8", qty: 120 }, { customerId: "C5", qty: 160 }] },
  "615-4451": { s: "S3", cbm: 0.1, moq: 3600, gen: { base: 6000, prof: "xmas", thisYear: 0.8 }, rec: "2026-09-08",
    countries: { DE: C(0.3, 0.37), AT: C(0.08, 0.1), FR: C(0.18, 0.09), BE: C(0.06, 0.05), NL: C(0.09, 0.09), PL: C(0.12, 0.16), UK: C(0.17, 0.14) },
    lastYear: [{ customerId: "C1", qty: 1200 }, { customerId: "C2", qty: 600 }, { customerId: "C8", qty: 840 }, { customerId: "C6", qty: 960 }] },
  "615-4463": { s: "S3", cbm: 0.12, moq: 2400, gen: { base: 4000, prof: "xmas", thisYear: 0.85 }, rec: "2026-09-15",
    countries: { DE: C(0.26, 0.24), AT: C(0.06, 0.06), FR: C(0.16, 0.12), BE: C(0.09, 0.12), NL: C(0.15, 0.2), PL: C(0.12, 0.13), UK: C(0.16, 0.13) },
    lastYear: [{ customerId: "C5", qty: 960 }, { customerId: "C4", qty: 480 }] },
  "615-4470": { s: "S3", cbm: 0.09, moq: 2400, gen: { base: 2500, prof: "xmas", thisYear: 0.7 }, rec: "2026-09-22",
    countries: { DE: C(0.34, 0.42), AT: C(0.1, 0.13), FR: C(0.14, 0.08), BE: C(0.05, 0.04), NL: C(0.1, 0.09), PL: C(0.12, 0.14), UK: C(0.15, 0.1) },
    lastYear: [{ customerId: "C1", qty: 600 }, { customerId: "C8", qty: 480 }, { customerId: "C6", qty: 360 }] },
  "615-4488": { s: "S3", cbm: 0.1, moq: 3200, gen: { base: 2200, prof: "xmas", from: 82, growth: 1 }, rec: "2026-09-01", launched: 82, lookalike: "615-4451",
    countries: { DE: C(0.3, 0.27), AT: C(0.07, 0.06), FR: C(0.18, 0.17), BE: C(0.06, 0.06), NL: C(0.11, 0.12), PL: C(0.12, 0.13), UK: C(0.16, 0.19) } },
  "615-4495": { s: "S3", cbm: 0.11, moq: 1200, gen: { base: 1200, prof: "advent", thisYear: 0.8 }, rec: "2026-08-18",
    countries: { DE: C(0.36, 0.34), AT: C(0.08, 0.08), FR: C(0.12, 0.13), BE: C(0.05, 0.05), NL: C(0.13, 0.13), PL: C(0.1, 0.1), UK: C(0.16, 0.17) } },
  // Garden (Thijs Mulder)
  "710-3305": { s: "S4", cbm: 0.17, moq: 3000, gen: { base: 420, prof: "summer" }, lots: [LT("2026-12-01", 5000)] },
  "710-3318": { s: "S4", cbm: 0.05, moq: 800, gen: { base: 110, prof: "summer" }, lots: [LT("2026-12-01", 900)] },
  "710-3340": { s: "S4", cbm: 0.1, moq: 1200, gen: { base: 260, prof: "summer" }, rec: "2026-07-20" },
  "710-3352": { s: "S4", cbm: 0.25, moq: 6000, gen: { base: 900, prof: "summer" }, rec: "2026-08-05" },
  "710-3355": { s: "S4", cbm: 0.12, moq: 1200, gen: { base: 120, prof: "summer" }, rec: "2026-08-05" },
  "710-3260": { s: "S4", cbm: 0.09, moq: 1000, gen: { base: 95, prof: "summer", thisYear: 0.55 }, lots: [LT("2026-03-10", 2800)] },
  // Tools (Thijs Mulder)
  "820-1150": { s: "S6", cbm: 0.2, moq: 2000, gen: { base: 430, prof: "flat" }, rec: "2026-11-26" },
  "820-1162": { s: "S6", cbm: 0.22, moq: 1000, gen: { base: 170, prof: "flat" }, rec: "2026-11-26" },
  "820-1188": { s: "S6", cbm: 0.1, moq: 3000, gen: { base: 720, prof: "flat" }, rec: "2026-10-01" },
};

function build(p: Product): PlanItem {
  const s = SPECS[p.sku];
  if (!s) throw new Error(`No planning data for ${p.sku}`);
  const h = history(p.sku, s.gen);
  for (const t of s.stockout ?? []) h[t] = 0;
  for (const [t, q] of Object.entries(s.bulk ?? {})) h[+t] += q;
  return {
    ...p, buyer: BUYER[p.group], supplierId: s.s, cbmCtn: s.cbm, moq: s.moq, history: h,
    stockout: s.stockout ?? [], lost: s.lost ?? {}, bulk: s.bulk ?? {},
    lots: s.lots ?? (p.onHand ? [{ on: s.rec ?? "2026-10-01", qty: p.onHand }] : []),
    launched: s.launched, lookalike: s.lookalike, countries: s.countries, lastYear: s.lastYear,
  };
}

export const planItems: PlanItem[] = catalogue.map(build);
export const planItem = (sku: string) => planItems.find((i) => i.sku === sku)!;
export const COUNTRY_NAME: Record<Country, string> = { DE: "Germany", AT: "Austria", FR: "France", BE: "Belgium", NL: "Netherlands", PL: "Poland", UK: "United Kingdom" };

// Supplier production time before shipping (weeks), from the PO history.
export const productionWeeks: Record<string, number> = { S1: 6, S2: 7, S3: 8, S4: 6, S5: 6, S6: 5 };

// POs placed with the supplier but not yet shipped (no documents in the inbound desk yet).
export const openPos: OpenPo[] = [
  { po: "4500-18803", sku: "482-1190", qty: 9600, ready: "2027-02-08", shipped: false },
  { po: "4500-18810", sku: "482-0877", qty: 6000, ready: "2027-02-15", shipped: false },
  { po: "4500-18812", sku: "482-0881", qty: 6000, ready: "2027-02-22", shipped: false },
  { po: "4500-18801", sku: "820-1150", qty: 6000, ready: "2027-01-11", shipped: false },
  { po: "4500-18798", sku: "820-1188", qty: 12000, ready: "2027-01-25", shipped: false },
];

// How past buyer adjustments turned out (forecast value added). Demo history.
export const adjustments: Adjustment[] = [
  { sku: "482-1190", by: "Sanne Bakker", on: "2026-09-07", pct: 15, why: "Baking show on TV in October", withPct: 88, withoutPct: 79 },
  { sku: "615-4451", by: "Mila de Groot", on: "2026-08-11", pct: 20, why: "Lanterns were the hit of the spring fair", withPct: 61, withoutPct: 77 },
  { sku: "710-3340", by: "Thijs Mulder", on: "2026-03-02", pct: 10, why: "Early spring forecast", withPct: 84, withoutPct: 81 },
  { sku: "530-2210", by: "Joris Visser", on: "2026-09-28", pct: -10, why: "Competitor price cut", withPct: 74, withoutPct: 80 },
  { sku: "482-1173", by: "Sanne Bakker", on: "2026-10-05", pct: 10, why: "New listing at a German chain", withPct: 86, withoutPct: 78 },
];

// What the planner caught or freed before today. Demo history, labelled in the UI.
export const plannerLedger = [
  { date: "2026-12-02", buyer: "Sanne Bakker" as Buyer, what: "PO 4500-18779 postponed 6 weeks", eur: 41800, kind: "cash" },
  { date: "2026-12-01", buyer: "Thijs Mulder" as Buyer, what: "Reorder raised 9 days earlier: solar lights", eur: 22600, kind: "sales" },
  { date: "2026-11-27", buyer: "Joris Visser" as Buyer, what: "Dead stock cleared: phone holders", eur: 6900, kind: "cash" },
  { date: "2026-11-24", buyer: "Mila de Groot" as Buyer, what: "Baubles pushed to the French desk", eur: 18400, kind: "sales" },
];
