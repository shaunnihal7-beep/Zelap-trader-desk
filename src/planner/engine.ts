// Planning engine: plain statistics, no AI. Forecast, reorder, stock health, markdowns, season and scenarios.
// It reads the inbound desk's containers (live ETAs, packed quantities, open problems) and the sales desk's open orders.
import type { CheckResult, Shipment } from "../types";
import type { BookedOrder } from "../sales/types";
import type { Arrival, Buyer, MarkdownOption, OpenPo, Plan, PlanAction, PlanItem, SeasonRow } from "./types";
import { config } from "../config";
import { addWorkdays, costOf, r2 } from "../sales/engine";
import { daysBetween, docOf } from "../engine/checks";
import { day, eur0, num } from "../engine/format";
import { supplierById } from "../data/suppliers";
import { customerById } from "../sales/data";
import { COUNTRY_NAME, productionWeeks, WEEKS } from "./data";

const P = config.planner;
export const PROMISE_WEEKS = 3; // a new order can wait this long for goods that are about to land
const FORECAST_WEEKS = 60;
const BACKTEST = 13;

// ---------- Weeks ----------
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
export const weekStart = (iso: string) => addDays(iso, -((new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7));
export const WEEK0 = weekStart(config.today); // this week; forecast week 0
export const weekDate = (k: number) => addDays(WEEK0, 7 * k);
export const weekOf = (iso: string) => Math.floor(daysBetween(WEEK0, iso) / 7);
const T0 = WEEKS; // history index of forecast week 0
export const SEASON_START = T0 - 22; // first week of this year's Christmas sell-in (ISO week 27)
export const SEASON_END = weekOf(`${config.today.slice(0, 4)}-${config.sales.christmasCutoff}`); // last forecast week of the season

// ---------- Demand and forecast ----------
// Demand = sales − one-off bulk orders + what customers asked for while it was sold out. null = sold out, demand unknown.
export function cleanDemand(it: Pick<PlanItem, "history" | "bulk" | "lost" | "stockout">): (number | null)[] {
  return it.history.map((h, t) => {
    if (it.stockout.includes(t)) return it.lost[t] ?? null;
    return h - (it.bulk[t] ?? 0);
  });
}

// Average demand per week-of-year over the years available, as a multiple of the overall average, lightly smoothed.
export function seasonalIndex(d: (number | null)[], to = d.length): number[] {
  const sum = Array(52).fill(0), n = Array(52).fill(0);
  for (let t = 0; t < to; t++) if (d[t] !== null) { sum[t % 52] += d[t]!; n[t % 52]++; }
  const m = sum.map((s, w) => (n[w] ? s / n[w] : 0));
  const avg = m.reduce((a, x) => a + x, 0) / 52;
  if (!avg) return Array(52).fill(1);
  const raw = m.map((x) => x / avg);
  return raw.map((x, w) => 0.25 * raw[(w + 51) % 52] + 0.5 * x + 0.25 * raw[(w + 1) % 52]);
}

// Current level: demand over the window divided by what the seasonal pattern expects there (ratio of sums, stable near zero).
export function levelOf(d: (number | null)[], idx: number[], from: number, to: number) {
  let s = 0, e = 0;
  for (let t = Math.max(0, from); t < to; t++) if (d[t] !== null) { s += d[t]!; e += idx[t % 52]; }
  return e > 0 ? s / e : 0;
}

export const project = (level: number, idx: number[], fromT: number, n: number, mult = 1) =>
  Array.from({ length: n }, (_, k) => level * idx[(fromT + k) % 52] * mult);

// Forecast made 13 weeks ago, compared with what happened, and with "same weeks last year".
export function backtest(d: (number | null)[], idxAt: (to: number) => number[], launched = 0) {
  const o = d.length - BACKTEST;
  const idx = idxAt(o);
  const level = levelOf(d, idx, Math.max(launched, o - 13), o);
  let actual = 0, err = 0, sq = 0, n = 0, naiveErr = 0, naiveOk = true;
  for (let t = o; t < d.length; t++) {
    if (d[t] === null) continue;
    const f = level * idx[t % 52];
    actual += d[t]!; err += Math.abs(d[t]! - f); sq += (d[t]! - f) ** 2; n++;
    const ly = t - 52 >= launched ? d[t - 52] : null;
    if (ly === null) naiveOk = false; else naiveErr += Math.abs(d[t]! - ly);
  }
  const acc = (e: number) => (actual > 0 ? Math.max(0, 1 - e / actual) : null);
  return { accuracy: acc(err), naive: naiveOk ? acc(naiveErr) : null, sigma: n ? Math.sqrt(sq / n) : 0 };
}

// Sum of a weekly series from week a over a (possibly fractional) number of weeks.
export function sumWeeks(f: number[], a: number, weeks: number) {
  let s = 0;
  const whole = Math.floor(weeks);
  for (let k = a; k < a + whole; k++) s += f[k] ?? 0;
  return s + (weeks - whole) * (f[a + whole] ?? 0);
}

// ---------- Supply ----------
const RISK_KINDS = ["documents", "identity", "weight"];

// Containers at sea with what the documents say was packed (live ETA), plus POs not yet shipped.
export function arrivalsOf(sku: string, shipments: Shipment[], checks: Map<string, CheckResult[]> | undefined, pos: OpenPo[], today: string): Arrival[] {
  const out: Arrival[] = [];
  for (const s of shipments) {
    if (s.booked || docOf(s, "GOODS_RECEIPT")) continue;
    const doc = docOf(s, "PACKING_LIST") ?? docOf(s, "INVOICE") ?? docOf(s, "PO")!;
    const l = doc.lines.find((x) => x.sku === sku);
    if (!l) continue;
    const risk = (checks?.get(s.id) ?? []).filter((c) => c.status === "fail" && RISK_KINDS.includes(c.kind)).map((c) => c.title);
    out.push({ id: s.id, label: `${s.containerNo} · PO ${s.poNumber}`, qty: l.qty, ready: addWorkdays(s.eta > today ? s.eta : today, config.sales.portToDcDays), ship: s.id, risk });
  }
  for (const p of pos) if (p.sku === sku) out.push({ id: p.po, label: `PO ${p.po}`, qty: p.qty, ready: p.ready, po: true });
  return out.sort((a, b) => a.ready.localeCompare(b.ready));
}

// Production time + the supplier's actual sailing times in the inbound desk (live ETAs) + port to DC.
export function leadTime(supplierId: string, shipments: Shipment[]) {
  const sail = shipments.filter((s) => s.supplierId === supplierId).map((s) => daysBetween(s.etd, s.eta));
  const sailing = r1(sail.length ? sail.reduce((a, x) => a + x, 0) / sail.length / 7 : 5.5);
  const production = productionWeeks[supplierId] ?? 6;
  const port = r1(config.sales.portToDcDays / 5);
  return { production, sailing, port, total: r1(production + sailing + port) };
}
const r1 = (n: number) => Math.round(n * 10) / 10;

// Weekly free-to-promise stock: what new orders can still get, counting goods that land within the promise window.
// Demand that cannot be served is lost (not carried to the next week).
export function projectStock(onHand: number, reserved: number, arrivals: Arrival[], f: number[], weeks: number) {
  const free: number[] = [], short: number[] = [], stock: number[] = [];
  let used = 0;
  for (let k = 0; k < weeks; k++) {
    const landed = (w: number) => arrivals.filter((a) => weekOf(a.ready) <= w).reduce((s, a) => s + a.qty, 0);
    const cap = onHand - reserved + landed(k + PROMISE_WEEKS) - used;
    const serve = Math.min(Math.max(cap, 0), f[k]);
    short.push(f[k] - serve); used += serve; free.push(cap - serve);
    stock.push(onHand - reserved + landed(k) - used);
  }
  return { free, short, stock };
}

// Reorder point that follows the season: the first week where the position drops below the lead-time demand + safety stock.
export function reorderPlan(position: number, f: number[], lead: number, safety: number, perCtn: number, moq: number, horizon: number) {
  for (let k = 0; k < horizon; k++) {
    const ip = position - sumWeeks(f, 0, k);
    const rop = sumWeeks(f, k, lead) + safety;
    if (ip < rop) {
      const need = sumWeeks(f, k, lead + P.coverWeeks) + safety - ip;
      const qty = Math.max(moq, Math.ceil(need / perCtn) * perCtn);
      return { orderBy: k, rop: Math.round(rop), target: Math.round(need + ip), qty };
    }
  }
  return { orderBy: null, rop: Math.round(sumWeeks(f, 0, lead) + safety), target: 0, qty: 0 };
}

// ---------- Markdowns ----------
// Hold, mark down now or later, or sell to a stock buyer: compared in euros over the horizon, after holding cost.
// Stock still unsold at the end is valued at what a stock buyer would pay.
export function markdownOptions(units: number, f: number[], price: number, cost: number, horizon = P.horizonWeeks): MarkdownOption[] {
  const run = (key: string, label: string, pct: number, from: number): MarkdownOption => {
    let stock = units, revenue = 0, holding = 0, cash13 = 0;
    for (let k = 0; k < horizon; k++) {
      const on = k >= from && pct > 0;
      const sell = Math.min(stock, f[k] * (on ? P.markdownLift[pct] : 1));
      const r = sell * price * (on ? 1 - pct / 100 : 1);
      revenue += r; if (k < 13) cash13 += r;
      stock -= sell;
      holding += (stock * cost * P.holdingPct) / 52;
    }
    const leftover = stock * cost * P.clearancePct;
    return { key, label, revenue: r2(revenue), leftover: r2(leftover), holding: r2(holding), net: r2(revenue + leftover - holding), sold: Math.round(units - stock), cash13: r2(cash13) };
  };
  const clearV = r2(units * cost * P.clearancePct);
  return [
    run("hold", "Hold at full price", 0, 0),
    run("md15", "15% off now", 15, 0),
    run("md30", "30% off now", 30, 0),
    run("md50", "50% off in 13 weeks", 50, 13),
    { key: "clear", label: "Sell to a stock buyer now", revenue: clearV, leftover: 0, holding: 0, net: clearV, sold: units, cash13: clearV },
  ];
}

// ---------- One product ----------
export interface Env {
  items: PlanItem[];
  shipments: Shipment[];
  checks?: Map<string, CheckResult[]>;
  orders: BookedOrder[];
  pos: OpenPo[];
  today: string;
  adj?: Record<string, number>; // buyer adjustment, % per sku
  demandMult?: (it: PlanItem) => number; // scenarios
  costMult?: (it: PlanItem) => number; // scenarios
}

export function planAll(env: Env): Plan[] {
  const revenue = env.items.map((it) => it.history.slice(-52).reduce((a, x) => a + x, 0) * it.listPrice * (1 - P.avgDiscount));
  const total = revenue.reduce((a, x) => a + x, 0);
  const order = env.items.map((_, i) => i).sort((a, b) => revenue[b] - revenue[a]);
  const cls: Record<string, "A" | "B" | "C"> = {};
  let cum = 0;
  for (const i of order) { cum += revenue[i]; cls[env.items[i].sku] = cum - revenue[i] < 0.8 * total ? "A" : cum - revenue[i] < 0.95 * total ? "B" : "C"; }
  const demandOf = new Map(env.items.map((it) => [it.sku, cleanDemand(it)]));
  return env.items.map((it) => planOne(it, env, cls[it.sku], demandOf));
}

function planOne(it: PlanItem, env: Env, cls: "A" | "B" | "C", demandOf: Map<string, (number | null)[]>): Plan {
  const d = demandOf.get(it.sku)!;
  const look = it.lookalike ? demandOf.get(it.lookalike)! : d;
  const idxAt = (to: number) => seasonalIndex(look, to);
  const index = idxAt(look.length);
  const level = levelOf(d, index, Math.max(it.launched ?? 0, T0 - 13), T0);
  const adjPct = env.adj?.[it.sku] ?? 0;
  const forecast = project(level, index, T0, FORECAST_WEEKS, (1 + adjPct / 100) * (env.demandMult?.(it) ?? 1));
  const bt = backtest(d, idxAt, it.launched ?? 0);

  const c = costOf(it, env.shipments);
  const cost = c.landed * (env.costMult?.(it) ?? 1);
  const price = r2(it.listPrice * (1 - P.avgDiscount));
  const lt = leadTime(it.supplierId, env.shipments);
  const safety = Math.round(P.serviceZ[cls] * bt.sigma * Math.sqrt(lt.total));
  const reserved = env.orders.reduce((a, o) => a + o.lines.filter((l) => l.sku === it.sku).reduce((s, l) => s + l.qty, 0), 0);
  const arrivals = arrivalsOf(it.sku, env.shipments, env.checks, env.pos, env.today);
  const position = it.onHand + arrivals.reduce((a, x) => a + x.qty, 0) - reserved;
  const season = it.season === "christmas";
  const rp = season || level === 0 ? { orderBy: null, rop: 0, target: 0, qty: 0 } : reorderPlan(position, forecast, lt.total, safety, it.perCtn, it.moq, P.horizonWeeks);
  const pr = projectStock(it.onHand, reserved, arrivals, forecast, P.horizonWeeks);

  const avg26 = sumWeeks(forecast, 0, 26) / 26;
  const freeNow = Math.max(0, it.onHand - reserved);
  const coverWeeks = avg26 > 0.5 ? freeNow / avg26 : null;
  const ageW = it.lots.reduce((a, l) => a + daysBetween(l.on, env.today) * l.qty, 0) / Math.max(1, it.onHand);
  const oldest = it.lots.length ? Math.max(...it.lots.map((l) => daysBetween(l.on, env.today))) : 0;
  const recent = d.slice(-26).reduce<number>((a, x) => a + (x ?? 0), 0);
  const health = season ? "season" : it.onHand > 0 && recent === 0 ? "dead"
    : it.onHand > 0 && ((coverWeeks === null) || coverWeeks > 26 || oldest > 365) ? "slow" : "healthy";

  return {
    item: it, cost: r2(cost), costSource: c.source, price, cls, demand: d.map((x) => x ?? 0), index, level, forecast, adjPct,
    accuracy: bt.accuracy, naive: bt.naive, sigma: bt.sigma,
    leadWeeks: lt.total, leadParts: { production: lt.production, sailing: lt.sailing, port: lt.port },
    safety, reserved, arrivals, position, rop: rp.rop, target: rp.target, orderBy: rp.orderBy, reorderQty: rp.qty,
    free: pr.free, short: pr.short, stock: pr.stock, shortUnits13: Math.round(pr.short.slice(0, 13).reduce((a, x) => a + x, 0)),
    coverWeeks, value: r2(it.onHand * cost), ageDays: Math.round(ageW), oldestDays: oldest,
    holdingYear: r2(it.onHand * cost * P.holdingPct), health,
  };
}

// ---------- Season tracker ----------
export const seasonCum = (d: number[], from: number, weeks: number) => {
  const tot = d.slice(from, from + weeks).reduce((a, x) => a + x, 0) || 1;
  let c = 0;
  return d.slice(from, from + weeks).map((x) => (c += x) / tot);
};
const SEASON_WEEKS = SEASON_END + 1 + (T0 - SEASON_START); // ISO 27 → the cutoff week

export function seasonRow(p: Plan, plans: Plan[], cutoff = weekDate(SEASON_END + 1)): SeasonRow {
  const it = p.item;
  const sold = it.history.slice(SEASON_START, T0).reduce((a, x) => a + x, 0);
  const bought = sold + it.onHand + p.arrivals.reduce((a, x) => a + x.qty, 0);
  // Last season's sell-in curve (or the look-alike's) is the plan's shape.
  const shape = it.launched !== undefined && it.lookalike ? plans.find((x) => x.item.sku === it.lookalike)!.demand : p.demand;
  const cum = seasonCum(shape, SEASON_START - 52, SEASON_WEEKS);
  const planPct = P.seasonPlanPct * cum[T0 - SEASON_START - 1];
  const projected = sold + Math.round(p.forecast.slice(0, SEASON_END + 1).reduce((a, f, k) => a + f - p.short[k], 0));
  const leftover = Math.max(0, bought - projected);
  const soldPct = bought ? sold / bought : 0;
  const countries = Object.entries(it.countries ?? {}).map(([cc, v]) => ({
    c: cc as SeasonRow["countries"][number]["c"], plan: v!.plan, sold: v!.sold,
    ratio: (v!.sold * soldPct) / (v!.plan * planPct || 1),
  }));
  return {
    plan: p, bought, sold, soldPct, planPct, projected, leftover, atRisk: r2(leftover * p.cost),
    late: p.arrivals.filter((a) => a.ready >= cutoff).map((a) => ({ qty: a.qty, label: a.label, ready: a.ready })),
    countries,
  };
}

// Season curve for the chart: planned and actual cumulative sell-through per week of the season.
export function seasonCurve(rows: SeasonRow[]) {
  const bought = rows.reduce((a, r) => a + r.bought * r.plan.cost, 0);
  const elapsed = T0 - SEASON_START;
  return Array.from({ length: SEASON_WEEKS }, (_, j) => {
    let plan = 0, actual = 0;
    for (const r of rows) {
      const it = r.plan.item;
      const shape = it.launched !== undefined && it.lookalike ? rows.find((x) => x.plan.item.sku === it.lookalike)?.plan.demand ?? r.plan.demand : r.plan.demand;
      plan += P.seasonPlanPct * seasonCum(shape, SEASON_START - 52, SEASON_WEEKS)[j] * r.bought * r.plan.cost;
      const sold = j < elapsed ? it.history.slice(SEASON_START, SEASON_START + j + 1).reduce((a, x) => a + x, 0)
        : r.sold + r.plan.forecast.slice(0, j - elapsed + 1).reduce((a, f, k) => a + f - r.plan.short[k], 0);
      actual += sold * r.plan.cost;
    }
    return { week: weekDate(j - elapsed), plan: plan / bought, actual: actual / bought, projected: j >= elapsed };
  });
}

const COUNTRY_OF: Record<string, string> = { Germany: "DE", Austria: "AT", France: "FR", Belgium: "BE", Netherlands: "NL", Poland: "PL", "United Kingdom": "UK" };

// ---------- Actions, ranked in euros ----------
export interface PoLine { sku: string; name: string; qty: number; topUp: boolean; cbm: number; value: number }
export interface PoDraft { supplierId: string; lines: PoLine[]; cbm: number; containers: number; fillBefore: number; fill: number; freightPerUnit: number; freightSaved: number; value: number; protectedEur: number }

// Reorders due within two weeks, combined per supplier; the last container is topped up with what needs stock next.
export function poDrafts(plans: Plan[]): PoDraft[] {
  const due = plans.filter((p) => p.orderBy !== null && p.orderBy <= 1);
  const out: PoDraft[] = [];
  for (const sid of [...new Set(due.map((p) => p.item.supplierId))]) {
    const lines: PoLine[] = due.filter((p) => p.item.supplierId === sid).map((p) => ({
      sku: p.item.sku, name: p.item.name, qty: p.reorderQty, topUp: false,
      cbm: (p.reorderQty / p.item.perCtn) * p.item.cbmCtn, value: p.reorderQty * (p.cost / config.sales.landedFactor),
    }));
    const cbm0 = lines.reduce((a, l) => a + l.cbm, 0);
    const containers = Math.max(1, Math.ceil(cbm0 / P.containerCbm));
    let space = containers * P.containerCbm - cbm0;
    const candidates = plans.filter((p) => p.item.supplierId === sid && p.health === "healthy" && !lines.some((l) => l.sku === p.item.sku) && p.level > 0)
      .sort((a, b) => (a.coverWeeks ?? 99) - (b.coverWeeks ?? 99));
    for (const p of candidates) {
      const room = sumWeeks(p.forecast, 0, 26) - p.position; // never top up beyond 26 weeks of cover
      const ctns = Math.min(Math.floor(space / p.item.cbmCtn), Math.floor(Math.max(0, room) / p.item.perCtn));
      if (ctns <= 0) continue;
      const qty = ctns * p.item.perCtn;
      lines.push({ sku: p.item.sku, name: p.item.name, qty, topUp: true, cbm: ctns * p.item.cbmCtn, value: qty * (p.cost / config.sales.landedFactor) });
      space -= ctns * p.item.cbmCtn;
    }
    const cbm = lines.reduce((a, l) => a + l.cbm, 0);
    const units = lines.reduce((a, l) => a + l.qty, 0);
    const topCbm = cbm - cbm0;
    const protectedEur = due.filter((p) => p.item.supplierId === sid)
      .reduce((a, p) => a + p.short.slice(Math.ceil(p.leadWeeks), Math.ceil(p.leadWeeks + P.coverWeeks)).reduce((s, x) => s + x, 0) * p.price, 0);
    out.push({
      supplierId: sid, lines, cbm: r1(cbm), containers, fillBefore: cbm0 / (containers * P.containerCbm), fill: cbm / (containers * P.containerCbm),
      freightPerUnit: r2((containers * P.freightPerContainer) / units), freightSaved: Math.round((topCbm / P.containerCbm) * P.freightPerContainer),
      value: r2(lines.reduce((a, l) => a + l.value, 0)), protectedEur: Math.round(protectedEur),
    });
  }
  return out;
}

// How many weeks an unshipped PO can move without running short (max 12), checked on the projection.
export function postponeWeeks(p: Plan, po: OpenPo): number {
  const base = projectStock(p.item.onHand, p.reserved, p.arrivals, p.forecast, P.horizonWeeks);
  if (base.short.some((x) => x > 0)) return 0; // never push supply out on an item that is running short
  const lost = base.short.reduce((a, x) => a + x, 0);
  let best = 0;
  for (let n = 1; n <= 12; n++) {
    const moved = p.arrivals.map((a) => (a.id === po.po ? { ...a, ready: addDays(a.ready, 7 * n) } : a));
    const pr = projectStock(p.item.onHand, p.reserved, moved, p.forecast, P.horizonWeeks);
    if (pr.short.reduce((a, x) => a + x, 0) <= lost && pr.free.every((x, k) => x >= Math.min(base.free[k], p.safety))) best = n; else break;
  }
  return best;
}

// "Enamel jug 1.5 L, cream" → "Enamel jug 1.5 L" unless another line would read the same.
const shortName = (name: string, all: string[]) => (all.filter((n) => n.split(",")[0] === name.split(",")[0]).length > 1 ? name : name.split(",")[0]);

export function buildActions(plans: Plan[], rows: SeasonRow[], pos: OpenPo[]): PlanAction[] {
  const out: PlanAction[] = [];
  const supplier = (id: string) => supplierById(id).short;

  for (const d of poDrafts(plans)) {
    const re = d.lines.filter((l) => !l.topUp), top = d.lines.filter((l) => l.topUp);
    const buyer = plans.find((p) => p.item.sku === re[0].sku)!.item.buyer;
    out.push({
      id: `po:${d.supplierId}`, kind: "reorder", buyer, supplierId: d.supplierId,
      title: `PO to ${supplier(d.supplierId)}: ${re.map((l) => `${num(l.qty)} × ${shortName(l.name, re.map((x) => x.name))}`).join(", ")}`,
      detail: `${re.length === 1 ? "This item drops" : `These ${re.length} items drop`} below the reorder point within two weeks. ${d.containers} container${d.containers > 1 ? "s" : ""}, ${Math.round(d.fillBefore * 100)}% full${top.length ? `; topped up with ${top.map((l) => `${num(l.qty)} × ${l.name.split(",")[0]}`).join(", ")} to ${Math.round(d.fill * 100)}%, saving ${eur0(d.freightSaved)} freight` : ""}.`,
      eur: d.protectedEur + d.freightSaved, eurLabel: "sales protected", cash: `PO value ${eur0(d.value)}`,
    });
  }

  for (const po of pos) {
    const p = plans.find((x) => x.item.sku === po.sku);
    if (!p) continue;
    const n = postponeWeeks(p, po);
    if (n < 4) continue;
    const value = po.qty * (p.cost / config.sales.landedFactor);
    out.push({
      id: `postpone:${po.po}`, kind: "postpone", buyer: p.item.buyer, sku: p.item.sku, po: po.po, weeks: n,
      title: `Postpone PO ${po.po} by ${n} weeks: ${num(po.qty)} × ${p.item.name}`,
      detail: `Stock and containers already coming cover ${Math.round((p.position - po.qty) / Math.max(1, sumWeeks(p.forecast, 0, 26) / 26))} weeks. Landing ${day(po.ready)} adds stock nobody needs yet; ${n} weeks later it still never runs short.`,
      eur: Math.round(value), eurLabel: `cash kept ${n} weeks longer`, cash: `saves ${eur0(value * P.holdingPct * n / 52)} holding cost`,
    });
  }

  for (const p of plans.filter((x) => x.health === "slow" || x.health === "dead")) {
    const units = Math.max(0, p.item.onHand - p.reserved);
    if (!units) continue;
    const opts = markdownOptions(units, p.forecast, p.price, p.cost);
    const hold = opts[0], best = [...opts].sort((a, b) => b.net - a.net)[0];
    if (best.key === "hold" || best.net - hold.net < 250) continue;
    out.push({
      id: `md:${p.item.sku}`, kind: best.key === "clear" ? "clear" : "markdown", buyer: p.item.buyer, sku: p.item.sku,
      title: `${best.key === "clear" ? "Sell to a stock buyer" : best.label.replace(" now", "")}: ${num(units)} × ${p.item.name}`,
      detail: `${p.health === "dead" ? "No sales in 26 weeks" : `${p.coverWeeks === null ? "No demand to speak of" : `${Math.round(p.coverWeeks)} weeks of cover`}`}, oldest stock ${Math.round(p.oldestDays / 30)} months, ${eur0(p.holdingYear)} a year to hold. ${best.label} beats holding by ${eur0(best.net - hold.net)} over 26 weeks.`,
      eur: Math.round(best.net - hold.net), eurLabel: "better than holding", cash: `${eur0(best.cash13)} cash in 13 weeks`,
    });
  }

  for (const r of rows) {
    // Where it sells: clearly ahead of the item's own average against plan (not just above plan: a weak season has none).
    const overall = r.soldPct / (r.planPct || 1);
    const strong = r.countries.filter((c) => c.ratio >= Math.max(0.8, 1.15 * overall)).map((c) => c.c as string);
    const who = (r.plan.item.lastYear ?? []).filter((x) => strong.includes(COUNTRY_OF[customerById(x.customerId).country]));
    if (!who.length || r.leftover <= 0) continue;
    const units = who.reduce((a, x) => a + x.qty, 0);
    out.push({
      id: `push:${r.plan.item.sku}`, kind: "push", buyer: r.plan.item.buyer, sku: r.plan.item.sku,
      title: `Push ${r.plan.item.name} where it sells: ${strong.map((c) => COUNTRY_NAME[c as keyof typeof COUNTRY_NAME]).join(", ")}`,
      detail: `${Math.round(r.soldPct * 100)}% sold against ${Math.round(r.planPct * 100)}% planned; ${num(r.leftover)} left at the end of the season. ${who.map((x) => customerById(x.customerId).short).join(", ")} bought ${num(units)} last season and haven't reordered. The list goes to their country desks.`,
      push: { countries: strong.map((c) => COUNTRY_NAME[c as keyof typeof COUNTRY_NAME]), customers: who },
      eur: Math.round(units * r.plan.price), eurLabel: "sold at full price", cash: `${eur0(units * r.plan.cost)} less left over`,
    });
  }
  return out.sort((a, b) => b.eur - a.eur);
}

export const buyerOf = (plans: Plan[], b: Buyer | "all") => (b === "all" ? plans : plans.filter((p) => p.item.buyer === b));
