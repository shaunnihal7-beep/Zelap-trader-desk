// Sales rules engine: plain code, no AI. Matching, promise dates, checks and the delay cascade.
// It reads the inbound desk's shipments and checks, so promises use what is really on the water.
import type { CheckResult, Shipment } from "../types";
import type {
  Allocated, Batch, BookedOrder, Customer, Draft, DraftLine, LineEdit, Match, Message, OrderFlags, Product, RawLine, SalesCheck, Segment,
} from "./types";
import { config } from "../config";
import { daysBetween, docOf } from "../engine/checks";
import { day, eur, eur0, num, pct } from "../engine/format";

const S = config.sales;
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ---------- Dates ----------
const isoOf = (d: Date) => d.toISOString().slice(0, 10);
const isWorkday = (d: Date) => d.getUTCDay() % 6 !== 0 && !S.holidays.includes(isoOf(d).slice(5));
export function addWorkdays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  for (let left = n; left > 0;) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (isWorkday(d)) left--;
  }
  return isoOf(d);
}
const latest = (dates: string[]) => [...dates].sort().at(-1) ?? null;

// ---------- Prices and cost ----------
export function netPrice(p: Product, c: Customer, qtyForVolume?: number) {
  const volume = qtyForVolume !== undefined && qtyForVolume >= S.volumeBreak.units;
  return r2(p.listPrice * (1 - c.discountPct / 100) * (volume ? 1 - S.volumeBreak.pct / 100 : 1));
}

// Landed cost from the newest supplier invoice in the inbound desk, else the catalogue buy price.
export function costOf(p: Product, shipments: Shipment[]) {
  const seen = shipments.flatMap((s) => {
    const inv = docOf(s, "INVOICE"), po = docOf(s, "PO")!;
    const il = inv?.lines.find((l) => l.sku === p.sku), pl = po.lines.find((l) => l.sku === p.sku);
    return il?.unitPrice !== undefined ? [{ s, inv: inv!, price: il.unitPrice, po: pl?.unitPrice }] : [];
  }).sort((a, b) => a.inv.received.localeCompare(b.inv.received));
  const last = seen.at(-1);
  const buy = last?.price ?? p.buyPrice ?? 0;
  const rise = last?.po ? (last.price - last.po) / last.po : 0;
  const source = last
    ? `latest invoice ${eur(last.price)} on PO ${last.s.poNumber}${Math.abs(rise) > 1e-9 ? `, ${pct(rise)} vs the agreed ${eur(last.po!)}` : ""}, × ${S.landedFactor} for freight and duty`
    : `catalogue buy price ${eur(buy)} × ${S.landedFactor} for freight and duty`;
  return { landed: buy * S.landedFactor, buy, rise, source };
}

// ---------- Item matching ----------
export const tokens = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);

// Customer memory → EAN → our article number → product search, where rarer words count for more.
export function matchLine(raw: RawLine, memory: Record<string, string>, products: Product[]): Match {
  const code = raw.code?.trim().toLowerCase();
  if (code && memory[code]) return { sku: memory[code], source: "memory", conf: 0.99, alternatives: [] };
  if (code) {
    const p = products.find((x) => x.ean === code) ?? products.find((x) => x.sku === code);
    if (p) return { sku: p.sku, source: p.ean === code ? "ean" : "article", conf: p.ean === code ? 0.99 : 1, alternatives: [] };
  }
  const said = raw.text.trim().toLowerCase();
  if (memory[said]) return { sku: memory[said], source: "memory", conf: 0.99, alternatives: [] };

  const sets = products.map((p) => new Set(tokens(p.keywords)));
  const df = (w: string) => sets.filter((s) => s.has(w)).length;
  const words = [...new Set(tokens(raw.text))];
  const scored = products.map((p, i) => ({ sku: p.sku, score: words.filter((w) => sets[i].has(w)).reduce((a, w) => a + 1 / df(w), 0) }))
    .sort((a, b) => b.score - a.score);
  const [best, second] = scored;
  if (!best || best.score === 0) return { sku: null, source: "none", conf: 0, alternatives: [] };
  const tied = scored.filter((s) => Math.abs(s.score - best.score) < 1e-9).map((s) => s.sku);
  const conf = tied.length > 1 ? 0.62 : best.score - (second?.score ?? 0) >= 1 - 1e-9 ? 0.95 : 0.85;
  return { sku: best.sku, source: "search", conf, alternatives: tied.length > 1 ? tied : [] };
}

// ---------- Supply and promises ----------
const RISK_KINDS = ["documents", "identity", "weight"];

// Free stock first, then each container still at sea in ETA order. Quantities are what the
// documents say was packed, not what was ordered.
export function supply(products: Product[], shipments: Shipment[], checks: Map<string, CheckResult[]>, today: string): Batch[] {
  const out: Batch[] = products.filter((p) => p.onHand > 0).map((p) => ({ id: "stock", sku: p.sku, qty: p.onHand, ready: addWorkdays(today, 1), risks: [] }));
  const incoming = shipments.filter((s) => !s.booked && !docOf(s, "GOODS_RECEIPT")).sort((a, b) => a.eta.localeCompare(b.eta));
  for (const s of incoming) {
    const po = docOf(s, "PO")!, pl = docOf(s, "PACKING_LIST"), inv = docOf(s, "INVOICE");
    const risks = (checks.get(s.id) ?? []).filter((c) => c.status === "fail" && RISK_KINDS.includes(c.kind)).map((c) => c.title);
    for (const l of (pl ?? inv ?? po).lines) {
      const ordered = po.lines.find((x) => x.sku === l.sku)?.qty ?? l.qty;
      out.push({
        id: s.id, sku: l.sku, qty: l.qty, ship: s, risks,
        ready: addWorkdays(s.eta > today ? s.eta : today, S.portToDcDays),
        note: l.qty !== ordered ? `${num(l.qty)} packed of ${num(ordered)} ordered` : undefined,
      });
    }
  }
  return out;
}

export type Pool = Map<Batch, number>;
export const makePool = (batches: Batch[]): Pool => new Map(batches.map((b) => [b, b.qty]));
export const freeQty = (pool: Pool, sku: string, stockOnly = false) =>
  [...pool].filter(([b]) => b.sku === sku && (!stockOnly || b.id === "stock")).reduce((a, [, q]) => a + q, 0);

export function take(pool: Pool, sku: string, qty: number): Allocated {
  const segs: Segment[] = [];
  let left = qty;
  for (const [b, rem] of pool) {
    if (left <= 0) break;
    if (b.sku !== sku || rem <= 0) continue;
    const q = Math.min(rem, left);
    pool.set(b, rem - q);
    segs.push({ batch: b, qty: q });
    left -= q;
  }
  return { segs, short: left };
}

export const deliveryOf = (seg: Segment, c: Customer) => addWorkdays(seg.batch.ready, c.transitDays);
export const lineDate = (a: Allocated, c: Customer) => (a.short || !a.segs.length ? null : latest(a.segs.map((s) => deliveryOf(s, c))));

// Booked orders reserve supply first-come, first-served.
export function allocateOrders(batches: Batch[], orders: BookedOrder[]) {
  const pool = makePool(batches);
  const lines = new Map<string, Allocated[]>();
  for (const o of [...orders].sort((a, b) => a.bookedOn.localeCompare(b.bookedOn) || a.id.localeCompare(b.id)))
    lines.set(o.id, o.lines.map((l) => take(pool, l.sku, l.qty)));
  return { pool, lines };
}

// ---------- Draft orders and quotes ----------
export interface Ctx { products: Product[]; pool: Pool; orders: BookedOrder[]; shipments: Shipment[]; today: string }

const RANK = { fail: 0, warn: 1, accepted: 2, pass: 3 };

export function buildDraft(m: Message, c: Customer, ctx: Ctx, edits: Record<number, LineEdit> = {}, flags: OrderFlags = {}): Draft {
  const quote = m.purpose === "quote";
  const pool: Pool = new Map(ctx.pool);
  const memory = Object.fromEntries(Object.entries(c.aliases).map(([k, a]) => [k.toLowerCase(), a.sku]));
  const bySku = (sku: string | null) => (sku ? ctx.products.find((p) => p.sku === sku) : undefined);

  const lines: DraftLine[] = m.lines.map((raw, i) => {
    const e = edits[i] ?? {};
    const match = matchLine(raw, memory, ctx.products);
    const sku = e.sku ?? match.sku;
    const product = bySku(sku);
    // Quotes are priced in full cartons straight away; orders get a suggestion instead.
    const qty = e.qty ?? (quote && product ? Math.ceil(raw.qty / product.perCtn) * product.perCtn : raw.qty);
    const agreed = product ? netPrice(product, c, quote ? qty : undefined) : 0;
    const substituteFor = e.sku && e.sku !== match.sku ? match.sku ?? undefined : undefined;
    const price = e.price ?? (substituteFor ? undefined : raw.price) ?? agreed;
    const alloc = product ? take(pool, product.sku, qty) : { segs: [], short: qty };
    return {
      i, raw, match, sku, product, qty, price, agreed, substituteFor, ...alloc,
      conf: e.confirmed ? 1 : Math.min(match.conf, raw.readConf),
      volume: quote && product !== undefined && agreed < netPrice(product, c),
      rounded: qty > raw.qty,
      delivery: lineDate(alloc, c),
    };
  });

  const checks: SalesCheck[] = [];
  const add = (x: Omit<SalesCheck, "fixes"> & Partial<Pick<SalesCheck, "fixes">>) => checks.push({ fixes: [], ...x });

  for (const l of lines) {
    const p = l.product;
    const e = edits[l.i] ?? {};
    if (!p) {
      add({ id: `match:${l.i}`, line: l.i, status: "fail", eur: 0, title: `No article found for “${l.raw.text}”`,
        detail: "Pick the article by hand. Your choice is remembered for this customer." });
      continue;
    }
    // Reading and matching confidence
    if (l.conf < S.reviewConfidence) {
      if (l.raw.readConf < S.reviewConfidence)
        add({ id: `read:${l.i}`, line: l.i, status: "fail", eur: 0, title: `Check the quantity: ${num(l.qty)} × ${p.name}`,
          detail: `The handwriting was read as ${num(l.raw.qty)} with ${Math.round(l.raw.readConf * 100)}% confidence. Confirm it, or ask the rep.`,
          fixes: [{ label: `${num(l.qty)} is right`, action: { type: "confirm", line: l.i }, tone: "primary" }] });
      else
        add({ id: `match:${l.i}`, line: l.i, status: "fail", eur: 0, title: `Check the article for “${l.raw.text}”`,
          detail: `Could be ${l.match.alternatives.map((s) => bySku(s)!.name).join(" or ")}. Your choice is remembered for ${c.short}.`,
          fixes: l.match.alternatives.map((s) => ({ label: bySku(s)!.name, action: { type: "pick", line: l.i, sku: s }, tone: s === l.sku ? "primary" : undefined })) });
    }
    // Full cartons
    if (!quote && l.qty % p.perCtn) {
      const up = Math.ceil(l.qty / p.perCtn) * p.perCtn;
      add({ id: `cartons:${l.i}`, line: l.i, status: "fail", eur: r2((up - l.qty) * l.price), title: `Not a full carton: ${p.name}`,
        detail: `${num(l.qty)} ordered; it ships in cartons of ${p.perCtn}. ${num(up)} is ${up / p.perCtn} full cartons (+${num(up - l.qty)} units, ${eur(r2((up - l.qty) * l.price))}).`,
        fixes: [{ label: `Round up to ${num(up)}`, action: { type: "qty", line: l.i, qty: up }, tone: "primary" }] });
    }
    // Price on the order vs the customer's agreement
    if (!quote && l.raw.price !== undefined && !l.substituteFor && Math.abs(l.agreed - l.raw.price) >= 0.005) {
      const gap = r2(Math.abs(l.agreed - l.raw.price) * l.qty);
      const fixed = e.price !== undefined && Math.abs(e.price - l.agreed) < 0.005;
      add({ id: `price:${l.i}`, line: l.i, status: fixed ? "pass" : e.priceAccepted ? "accepted" : "fail", eur: gap,
        title: fixed ? `Agreed price applied: ${p.name}` : `Price on the order ${l.raw.price < l.agreed ? "below" : "above"} the agreement: ${p.name}`,
        detail: `${c.short} wrote ${eur(l.raw.price)}; the agreed price is ${eur(l.agreed)} (list ${eur(p.listPrice)} − ${c.discountPct}%). ${eur(gap)} on ${num(l.qty)} units.${e.priceAccepted ? " Accepted by you." : ""}`,
        fixes: fixed || e.priceAccepted ? [] : [
          { label: `Use agreed ${eur(l.agreed)}`, action: { type: "price", line: l.i, price: l.agreed }, tone: "primary" },
          { label: `Accept ${eur(l.raw.price)}`, action: { type: "acceptPrice", line: l.i } }] });
    }
    // Availability, substitutes, containers at risk, season
    if (l.short) {
      const sub = (p.substitutes ?? []).map((s) => bySku(s)!).find((s) => freeQty(pool, s.sku) >= l.qty);
      add({ id: `stock:${l.i}`, line: l.i, status: "fail", eur: r2(l.qty * l.price), title: `Sold out: ${p.name}`,
        detail: `${num(l.qty - l.short)} of ${num(l.qty)} available, and none on the water.${sub ? ` ${sub.name} is the same item and price, with ${num(freeQty(pool, sub.sku))} free. The confirmation tells the customer it is a substitute.` : ""}`,
        fixes: sub ? [{ label: `Offer ${sub.name.split(", ").at(-1)}`, action: { type: "substitute", line: l.i, sku: sub.sku }, tone: "primary" }] : [] });
    } else {
      if (l.substituteFor)
        add({ id: `stock:${l.i}`, line: l.i, status: "pass", eur: r2(l.qty * l.price), title: `Substitute offered: ${p.name}`,
          detail: `Instead of ${bySku(l.substituteFor)!.name}, which is sold out. The sale is kept.` });
      for (const s of l.segs.filter((x) => x.batch.risks.length))
        add({ id: `risk:${l.i}:${s.batch.id}`, line: l.i, status: "warn", eur: 0, title: `On a container with an open problem: ${p.name}`,
          detail: `${s.qty === l.qty ? `All ${num(l.qty)}` : `${num(s.qty)} of ${num(l.qty)}`} come on ${s.batch.ship!.containerNo} (PO ${s.batch.ship!.poNumber}, ETA ${day(s.batch.ship!.eta)}). Inbound desk: ${s.batch.risks.join("; ")}.` });
      if (p.season === "christmas" && l.delivery && l.delivery > `${ctx.today.slice(0, 4)}-${S.christmasCutoff}`)
        add({ id: `season:${l.i}`, line: l.i, status: "warn", eur: 0, title: `Arrives after the Christmas selling window: ${p.name}`,
          detail: `Earliest delivery ${day(l.delivery)}${l.delivery.slice(0, 4) !== ctx.today.slice(0, 4) ? ` ${l.delivery.slice(0, 4)}` : ""}. Most stores stop selling Christmas stock in mid-December. Ask before you confirm.` });
    }
    // Margin on the newest landed cost
    if (l.price > 0) {
      const cost = costOf(p, ctx.shipments);
      const margin = (l.price - cost.landed) / l.price;
      if (margin < S.marginFloor)
        add({ id: `margin:${l.i}`, line: l.i, status: "warn", eur: 0,
          title: `Margin ${(margin * 100).toFixed(1)}%, below the ${S.marginFloor * 100}% floor: ${p.name}`,
          detail: `Selling at ${eur(l.price)}; landed cost is now ${eur(cost.landed)} (${cost.source}). ${eur(r2((cost.landed - l.price * (1 - S.marginFloor)) * l.qty))} under the floor on this line.` });
    }
  }

  const total = r2(lines.reduce((a, l) => a + l.qty * l.price, 0));
  const cost = lines.reduce((a, l) => a + (l.product ? costOf(l.product, ctx.shipments).landed * l.qty : 0), 0);
  const dates = lines.flatMap((l) => l.segs.map((s) => deliveryOf(s, c)));
  const complete = lines.every((l) => l.product && !l.short) ? latest(dates) : null;

  const matched = lines.filter((l) => l.product);
  if (matched.length === lines.length && lines.every((l) => l.conf >= S.reviewConfidence)) {
    const n = (src: Match["source"]) => lines.filter((l) => l.match.source === src).length;
    const parts = [[n("memory"), `${c.short}'s own wording or codes (customer memory)`], [n("ean"), "barcode"], [n("article"), "our article number"], [n("search"), "product search"]]
      .filter(([k]) => k).map(([k, t]) => `${k} by ${t}`);
    add({ id: "match", status: "pass", eur: 0, title: `All ${lines.length} lines matched`, detail: parts.join(", ") + "." });
  }

  if (!quote) {
    if (m.requested) {
      const early = lines.filter((l) => l.segs.some((s) => deliveryOf(s, c) <= m.requested!)).length;
      if (complete && complete <= m.requested)
        add({ id: "date", status: "pass", eur: 0, title: `Delivers by the requested ${day(m.requested)}`, detail: `Complete order delivered ${day(complete)}.` });
      else if (flags.split && early)
        add({ id: "date", status: "pass", eur: 0, title: "Split delivery agreed",
          detail: `What is in stock goes now; the rest follows as it lands. Requested ${day(m.requested)}.` });
      else
        add({ id: "date", status: "warn", eur: 0, title: `Requested by ${day(m.requested)}, complete order ${complete ? day(complete) : "not possible yet"}`,
          detail: early ? `${early} of ${lines.length} lines can arrive in time. Ship what is in stock now and the rest as it lands.` : "Nothing on this order can make the requested date. Agree a new date with the customer.",
          fixes: early && complete ? [{ label: "Ship what's in stock now", action: { type: "split" }, tone: "primary" }] : [] });
    }

    const over = r2(c.openBalance + total - c.creditLimit);
    if (c.overdueDays > S.creditOverdueDays || over > 0)
      add({ id: "credit", status: flags.released ? "accepted" : "fail", eur: 0,
        title: flags.released ? "Credit hold released by finance" : c.overdueDays > S.creditOverdueDays ? `Credit hold: invoice ${c.overdueDays} days overdue` : `Over the credit limit by ${eur0(over)}`,
        detail: `Open balance ${eur0(c.openBalance)} of a ${eur0(c.creditLimit)} limit${over > 0 ? `; this order takes it ${eur0(over)} over` : ""}. Oldest unpaid invoice ${c.overdueDays} days. Finance decides; the order waits, it is not lost.`,
        fixes: flags.released ? [] : [{ label: "Release credit hold (finance)", action: { type: "release" } }] });
    else
      add({ id: "credit", status: "pass", eur: 0, title: "Within the credit limit", detail: `${eur0(c.openBalance + total)} of ${eur0(c.creditLimit)} used, nothing overdue.` });

    const sig = (ls: { sku: string | null; qty: number }[]) => ls.map((x) => `${x.sku}×${x.qty}`).sort().join(",");
    const dup = ctx.orders.find((o) => o.customerId === c.id && daysBetween(o.bookedOn, m.receivedAt.slice(0, 10)) <= S.duplicateDays && sig(o.lines) === sig(lines));
    if (dup)
      add({ id: "duplicate", status: "fail", eur: total, title: `Already booked as ${dup.id}`,
        detail: `Same ${dup.lines.length} lines and quantities as ${dup.id}, booked ${day(dup.bookedOn)} (their ref. ${dup.ref}). Booking it again would ship everything twice.`,
        fixes: [{ label: "Close as duplicate and reply", action: { type: "duplicate", so: dup.id }, tone: "primary" }] });
  }

  if (!checks.some((x) => x.id.startsWith("margin:")) && matched.length)
    add({ id: "margin", status: "pass", eur: 0, title: `Margin above ${S.marginFloor * 100}% on every line`, detail: "Checked against the newest landed cost from the inbound desk." });

  checks.sort((a, b) => RANK[a.status] - RANK[b.status] || (a.line ?? 99) - (b.line ?? 99));
  const planDates = flags.split ? [...new Set(dates)].sort() : complete ? [complete] : [];
  return {
    lines, checks, total, complete,
    margin: total ? (total - cost) / total : null,
    plan: planDates.map((d) => ({ date: d, lines: flags.split ? lines.filter((l) => l.segs.some((s) => deliveryOf(s, c) === d)).length : lines.length })),
    status: checks.some((x) => x.status === "fail") ? "needs-attention" : "ready",
  };
}

// Booked with no one touching it: trusted customer, every check passed, confident matches, under the limit.
export const autopilotOk = (d: Draft, c: Customer) =>
  c.autopilot && d.total <= c.autopilotMaxEur && d.checks.every((x) => x.status === "pass") && d.lines.every((l) => l.conf >= S.autopilotConfidence);

// ---------- The delay cascade ----------
export interface Impact {
  order: BookedOrder;
  customer: Customer;
  moved: { sku: string; qty: number; price: number; from: string | null; to: string | null; ships: Shipment[] }[];
  stockAhead: boolean;
}

export function delayImpact(orders: BookedOrder[], before: Map<string, Allocated[]>, after: Map<string, Allocated[]>, customers: Customer[]): Impact[] {
  const out: Impact[] = [];
  for (const o of orders) {
    const c = customers.find((x) => x.id === o.customerId)!;
    const rows = o.lines.map((l, k) => {
      const a = after.get(o.id)![k];
      return { ...l, from: lineDate(before.get(o.id)![k], c), to: lineDate(a, c), ships: a.segs.flatMap((s) => (s.batch.ship ? [s.batch.ship] : [])), stock: a.segs.every((s) => s.batch.id === "stock") };
    });
    const moved = rows.filter((r) => r.to !== r.from && (r.to === null || (r.from !== null && r.to > r.from)));
    if (moved.length) out.push({ order: o, customer: c, moved, stockAhead: rows.some((r) => !moved.includes(r) && r.stock) });
  }
  return out;
}

// ---------- Ordering rhythm ----------
export function rhythm(history: { date: string; eur: number }[], today: string) {
  const gaps = history.slice(1).map((h, i) => daysBetween(history[i].date, h.date)).sort((a, b) => a - b);
  const median = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
  const since = daysBetween(history.at(-1)!.date, today);
  const avg = (xs: { eur: number }[]) => xs.reduce((a, x) => a + x.eur, 0) / Math.max(1, xs.length);
  const trend = history.length >= 6 ? avg(history.slice(-3)) / avg(history.slice(-6, -3)) : 1;
  const late = since > Math.max(median * 1.5, median + 14);
  const signal: "late" | "shrinking" | null = late ? "late" : trend < 0.7 ? "shrinking" : null;
  const text = late
    ? `No order for ${since} days; usually every ${median} days.`
    : signal === "shrinking" ? `Last 3 orders ${Math.round((1 - trend) * 100)}% smaller than the 3 before.` : `Orders every ${median} days, on rhythm.`;
  return { median, since, trend, signal, text };
}
