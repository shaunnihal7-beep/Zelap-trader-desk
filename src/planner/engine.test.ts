import { describe, expect, test } from "vitest";
import { baseShipments } from "../data/shipments";
import { initialRules } from "../data/history";
import { runChecks } from "../engine/checks";
import { bookedOrders, products as salesProducts } from "../sales/data";
import { config } from "../config";
import { openPos, planItems } from "./data";
import {
  backtest, buildActions, cleanDemand, leadTime, levelOf, markdownOptions, planAll, poDrafts, postponeWeeks, projectStock,
  reorderPlan, seasonalIndex, seasonRow, sumWeeks, weekDate, weekOf,
} from "./engine";
import type { Arrival } from "./types";

const pattern = (w: number) => 100 * (1 + 0.5 * Math.sin((2 * Math.PI * w) / 52));
const perfect = Array.from({ length: 104 }, (_, t) => pattern(t % 52));
const envFor = (shipments = baseShipments) => ({
  items: planItems, shipments, checks: new Map(shipments.map((s) => [s.id, runChecks(s, initialRules, shipments)])),
  orders: bookedOrders, pos: openPos, today: config.today,
});

describe("forecast", () => {
  test("a flat history has a flat seasonal index", () => {
    expect(seasonalIndex(Array(104).fill(50)).every((x) => Math.abs(x - 1) < 1e-9)).toBe(true);
  });
  test("the seasonal index averages to 1", () => {
    const idx = seasonalIndex(perfect);
    expect(idx.reduce((a, x) => a + x, 0) / 52).toBeCloseTo(1, 6);
  });
  test("a repeating pattern is backtested as nearly perfect and beats nothing worse than last year", () => {
    const bt = backtest(perfect, (to) => seasonalIndex(perfect, to));
    expect(bt.accuracy!).toBeGreaterThan(0.97);
    expect(bt.naive).toBeCloseTo(1, 6);
  });
  test("cleaning removes bulk orders, adds lost demand and leaves unknown sold-out weeks out", () => {
    const d = cleanDemand({ history: [10, 500, 0, 0], bulk: { 1: 480 }, lost: { 2: 12 }, stockout: [2, 3] });
    expect(d).toEqual([10, 20, 12, null]);
    expect(levelOf(d, Array(52).fill(1), 0, 4)).toBeCloseTo(14, 6);
  });
  test("fractional weeks are summed pro rata", () => {
    expect(sumWeeks([10, 20, 30], 0, 1.5)).toBe(20);
    expect(sumWeeks([10, 20, 30], 1, 5)).toBe(50);
  });
});

describe("reorder and projection", () => {
  const f = Array(60).fill(100);
  test("below the reorder point: order now, in full cartons and at least the minimum", () => {
    const r = reorderPlan(500, f, 10, 200, 24, 600, 26);
    expect(r.orderBy).toBe(0);
    expect(r.rop).toBe(1200);
    expect(r.qty % 24).toBe(0);
    expect(r.qty).toBeGreaterThanOrEqual(1800 + 200 - 500);
  });
  test("with enough stock the order date is in the future", () => {
    const r = reorderPlan(3000, f, 10, 200, 24, 600, 26);
    expect(r.orderBy).toBe(19); // 3,000 − 100 a week first drops below the 1,200 reorder point in week 19
  });
  test("goods that land within the promise window serve new orders; unserved demand is lost, not carried", () => {
    const arr: Arrival[] = [{ id: "c", label: "c", qty: 1000, ready: weekDate(5) }];
    const p = projectStock(0, 0, arr, f, 8);
    expect(p.short.slice(0, 2)).toEqual([100, 100]);
    expect(p.short[2]).toBe(0);
    expect(p.free[2]).toBe(900);
  });
  test("a later arrival means more weeks short", () => {
    const early = projectStock(0, 0, [{ id: "c", label: "c", qty: 5000, ready: weekDate(4) }], f, 13);
    const late = projectStock(0, 0, [{ id: "c", label: "c", qty: 5000, ready: weekDate(7) }], f, 13);
    expect(late.short.reduce((a, x) => a + x, 0) - early.short.reduce((a, x) => a + x, 0)).toBe(300);
  });
  test("week helpers agree", () => {
    expect(weekOf(weekDate(7))).toBe(7);
    expect(weekDate(0)).toBe("2026-11-30");
  });
});

describe("markdowns", () => {
  test("dead stock: selling to a stock buyer beats holding it", () => {
    const o = markdownOptions(1000, Array(26).fill(0), 10, 4);
    expect([...o].sort((a, b) => b.net - a.net)[0].key).toBe("clear");
    expect(o[0].holding).toBeGreaterThan(0);
  });
  test("stock that sells through at full price is held", () => {
    const o = markdownOptions(500, Array(26).fill(100), 10, 4);
    expect([...o].sort((a, b) => b.net - a.net)[0].key).toBe("hold");
  });
  test("a slow item: a small early markdown beats a big late one", () => {
    const o = markdownOptions(2400, Array(26).fill(20), 13.4, 7.4);
    const by = Object.fromEntries(o.map((x) => [x.key, x.net]));
    expect(by.md30).toBeGreaterThan(by.md50);
    expect(by.md30).toBeGreaterThan(by.hold);
  });
});

describe("on the demo data", () => {
  const plans = planAll(envFor());
  const bySku = (s: string) => plans.find((p) => p.item.sku === s)!;

  test("every product has planning data, two years of history and stock lots that add up", () => {
    expect(planItems.length).toBe(33);
    for (const it of planItems) {
      expect(it.history.length).toBe(104);
      expect(it.lots.reduce((a, l) => a + l.qty, 0)).toBe(it.onHand);
    }
  });
  test("items shared with the sales inbox keep the same stock", () => {
    for (const p of salesProducts) expect(planItems.find((i) => i.sku === p.sku)!.onHand).toBe(p.onHand);
  });
  test("the forecast beats 'same weeks last year' or matches it on most products", () => {
    const both = plans.filter((p) => p.accuracy !== null && p.naive !== null);
    expect(both.filter((p) => p.accuracy! >= p.naive! - 0.01).length / both.length).toBeGreaterThan(0.85);
  });
  test("open customer orders and packed quantities feed the position", () => {
    const bowls = bySku("482-1173");
    expect(bowls.reserved).toBe(300);
    expect(bowls.arrivals[0].qty).toBe(5950); // packing list, not the 6,000 ordered
    expect(bowls.position).toBe(420 + 5950 - 300);
  });
  test("a 3-week delay on MSKU4821930 puts exactly its three products at risk and lengthens the lead time", () => {
    const late = baseShipments.map((s) => (s.id === "SH-1001" ? { ...s, eta: "2027-01-09" } : s));
    const after = planAll(envFor(late));
    const risen = after.filter((p) => p.shortUnits13 - bySku(p.item.sku).shortUnits13 > 100).map((p) => p.item.sku).sort();
    expect(risen).toEqual(["482-1173", "482-1190", "482-1204"]);
    expect(leadTime("S1", late).total).toBeGreaterThan(leadTime("S1", baseShipments).total);
  });
  test("a PO landing in excess stock can be postponed; one that is needed cannot", () => {
    expect(postponeWeeks(bySku("482-0877"), openPos.find((p) => p.po === "4500-18810")!)).toBeGreaterThanOrEqual(4);
    expect(postponeWeeks(bySku("482-1190"), openPos.find((p) => p.po === "4500-18803")!)).toBeLessThan(4);
  });
  test("POs never overfill a container and top-ups only add whole cartons", () => {
    for (const d of poDrafts(plans)) {
      expect(d.fill).toBeLessThanOrEqual(1);
      expect(d.fill).toBeGreaterThanOrEqual(d.fillBefore);
      for (const l of d.lines) expect(l.qty % planItems.find((i) => i.sku === l.sku)!.perCtn).toBe(0);
    }
  });
  test("the season adds up: bought = sold + stock + still coming, and it is behind plan", () => {
    const rows = plans.filter((p) => p.item.season === "christmas").map((p) => seasonRow(p, plans));
    for (const r of rows) {
      expect(r.bought).toBe(r.sold + r.plan.item.onHand + r.plan.arrivals.reduce((a, x) => a + x.qty, 0));
      expect(r.leftover).toBe(Math.max(0, r.bought - r.projected));
    }
    const v = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r) * r.plan.cost, 0);
    expect(v((r) => r.sold) / v((r) => r.bought)).toBeLessThan(v((r) => r.planPct * r.bought) / v((r) => r.bought));
  });
  test("actions are ranked by euros and each has one owner", () => {
    const rows = plans.filter((p) => p.item.season === "christmas").map((p) => seasonRow(p, plans));
    const a = buildActions(plans, rows, openPos);
    expect(a.length).toBeGreaterThan(5);
    expect(a.every((x, i) => i === 0 || a[i - 1].eur >= x.eur)).toBe(true);
    expect(new Set(a.map((x) => x.id)).size).toBe(a.length);
  });
});

test("no postponing a PO for an item that is running short", () => {
  const plans = planAll(envFor(baseShipments.map((s) => (s.id === "SH-1001" ? { ...s, eta: "2027-01-09" } : s))));
  const mats = plans.find((p) => p.item.sku === "482-1190")!;
  expect(mats.shortUnits13).toBeGreaterThan(0);
  expect(postponeWeeks(mats, openPos.find((p) => p.po === "4500-18803")!)).toBe(0);
});
