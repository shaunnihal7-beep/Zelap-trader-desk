import { describe, expect, it } from "vitest";
import { addWorkdays, allocateOrders, autopilotOk, buildDraft, costOf, delayImpact, matchLine, rhythm, supply, type Ctx } from "./engine";
import { bookedOrders, customerById, customers, eanOf, messages, productBySku, products } from "./data";
import { baseShipments } from "../data/shipments";
import { initialRules } from "../data/history";
import { runChecks } from "../engine/checks";
import type { Shipment } from "../types";
import type { LineEdit, OrderFlags } from "./types";

const TODAY = "2026-12-03";
const checksOf = (ships: Shipment[]) => new Map(ships.map((s) => [s.id, runChecks(s, initialRules, ships)]));
const delayed = (id: string, eta: string) => baseShipments.map((s) => (s.id === id ? { ...s, eta } : s));

function ctxFor(ships = baseShipments): Ctx {
  const { pool } = allocateOrders(supply(products, ships, checksOf(ships), TODAY), bookedOrders);
  return { products, pool, orders: bookedOrders, shipments: ships, today: TODAY };
}
const msg = (id: string) => messages.find((m) => m.id === id)!;
const draft = (id: string, edits: Record<number, LineEdit> = {}, flags: OrderFlags = {}, ctx = ctxFor()) =>
  buildDraft(msg(id), customerById(msg(id).customerId), ctx, edits, flags);
const check = (d: ReturnType<typeof draft>, id: string) => d.checks.find((c) => c.id === id);

describe("working days", () => {
  it("skips weekends and Christmas", () => {
    expect(addWorkdays("2026-12-19", 4)).toBe("2026-12-24"); // Sat ETA → ready Thu
    expect(addWorkdays("2026-12-24", 2)).toBe("2026-12-29"); // over Christmas and the weekend
    expect(addWorkdays("2026-12-30", 2)).toBe("2027-01-04"); // over New Year
  });
});

describe("item matching", () => {
  it("matches by customer memory, barcode, article number and product search", () => {
    const mem = { "hg-44810": "482-1173" };
    expect(matchLine({ code: "HG-44810", text: "x", qty: 1, readConf: 1 }, mem, products)).toMatchObject({ sku: "482-1173", source: "memory" });
    expect(matchLine({ code: eanOf("710-3340"), text: "x", qty: 1, readConf: 1 }, {}, products)).toMatchObject({ sku: "710-3340", source: "ean" });
    expect(matchLine({ code: "820-1150", text: "x", qty: 1, readConf: 1 }, {}, products)).toMatchObject({ sku: "820-1150", source: "article", conf: 1 });
    expect(matchLine({ text: "Emaille-Kanne 1,5 L creme", qty: 1, readConf: 1 }, {}, products)).toMatchObject({ sku: "482-1222", source: "search", conf: 0.95 });
  });
  it("asks a person when two articles fit equally well", () => {
    const m = matchLine({ text: "rękawice ogrodowe", qty: 1, readConf: 1 }, {}, products);
    expect(m.conf).toBeLessThan(0.9);
    expect(m.alternatives).toEqual(["710-3352", "710-3355"]);
  });
  it("every line of every message finds the intended article", () => {
    const want: Record<string, string[]> = {
      "M-501": ["482-1173", "530-2210", "710-3340", "482-1215", "482-1222"], "M-502": ["820-1150", "820-1188"],
      "M-503": ["615-4402", "615-4417"], "M-504": ["710-3340", "710-3352", "710-3305", "820-1188", "710-3318"],
      "M-506": ["482-1204", "482-1215", "530-2234"], "M-507": ["482-1190", "615-4417"],
    };
    for (const [id, skus] of Object.entries(want)) expect(draft(id).lines.map((l) => l.sku)).toEqual(skus);
  });
});

describe("available to promise", () => {
  it("promises the hero bowls from stock, then the container at sea, using the packed quantity", () => {
    const d = draft("M-501", { 0: { qty: 300 } });
    const bowls = d.lines[0];
    expect(bowls.segs.map((s) => [s.batch.id, s.qty])).toEqual([["stock", 120], ["SH-1001", 180]]);
    expect(bowls.segs[1].batch.note).toBe("5,950 packed of 6,000 ordered");
    expect(bowls.delivery).toBe("2026-12-29");
    expect(d.lines[1].delivery).toBe("2026-12-08");
  });
  it("never promises more than a container carries", () => {
    const ships = baseShipments;
    const batches = supply(products, ships, checksOf(ships), TODAY);
    const { pool } = allocateOrders(batches, bookedOrders);
    for (const [b, left] of pool) expect(left, `${b.id} ${b.sku}`).toBeGreaterThanOrEqual(0);
  });
});

describe("the hero order (Müller, Excel)", () => {
  const d = draft("M-501");
  it("finds exactly the planted problems", () => {
    expect(d.checks.filter((c) => c.status === "fail").map((c) => c.id).sort()).toEqual(["cartons:0", "price:3", "stock:4"]);
    expect(d.checks.filter((c) => c.status === "warn").map((c) => c.id).sort()).toEqual(["date", "margin:0"]);
    expect(d.status).toBe("needs-attention");
  });
  it("rounds to full cartons and puts a value on it", () => {
    expect(check(d, "cartons:0")!.detail).toContain("300 is 12 full cartons (+10 units, €33.00)");
  });
  it("catches the customer's old price", () => {
    expect(check(d, "price:3")!.eur).toBe(96);
    expect(check(d, "price:3")!.detail).toContain("wrote €2.79; the agreed price is €2.99");
  });
  it("warns that the latest supplier invoice ate the margin", () => {
    const c = costOf(productBySku("482-1173"), baseShipments);
    expect(c.buy).toBe(2.14);
    expect(check(d, "margin:0")!.title).toContain("Margin 18.9%");
    expect(check(d, "margin:0")!.detail).toContain("+3.9% vs the agreed €2.06");
  });
  it("offers the sage-green jug for the sold-out cream one", () => {
    expect(check(d, "stock:4")!.fixes[0].action).toEqual({ type: "substitute", line: 4, sku: "482-1223" });
  });
  it("becomes ready once the fixes are applied, with a split delivery", () => {
    const fixed = draft("M-501", { 0: { qty: 300 }, 3: { price: 2.99 }, 4: { sku: "482-1223" } }, { split: true });
    expect(fixed.status).toBe("ready");
    expect(fixed.plan.map((p) => p.date)).toEqual(["2026-12-08", "2026-12-29"]);
    expect(check(fixed, "price:3")!.status).toBe("pass");
    expect(fixed.total).toBe(r(300 * 3.3 + 240 * 5.96 + 120 * 5.36 + 480 * 2.99 + 96 * 4.46));
  });
  it("moves the bowls three weeks when the container is delayed", () => {
    const late = draft("M-501", { 0: { qty: 300 } }, {}, ctxFor(delayed("SH-1001", "2027-01-09")));
    expect(late.lines[0].delivery).toBe("2027-01-18");
  });
});
const r = (n: number) => Math.round(n * 100) / 100;

describe("the other messages", () => {
  it("books Brandt's routine reorder on autopilot, and nothing else", () => {
    const auto = messages.filter((m) => m.purpose === "order").filter((m) => autopilotOk(draft(m.id), customerById(m.customerId)));
    expect(auto.map((m) => m.id)).toEqual(["M-502"]);
  });
  it("holds Lefèvre on credit and warns the baubles miss Christmas on a container at risk", () => {
    const d = draft("M-503");
    expect(check(d, "credit")!.status).toBe("fail");
    expect(check(d, "season:0")!.detail).toContain("15 Jan 2027");
    expect(check(d, "risk:0:SH-1004")!.detail).toContain("Missing: Packing list");
    expect(check(draft("M-503", {}, { released: true }), "credit")!.status).toBe("accepted");
  });
  it("asks the rep about the handwriting and the gloves, and rounds the hose", () => {
    const d = draft("M-504");
    expect(d.checks.filter((c) => c.status === "fail").map((c) => c.id).sort()).toEqual(["cartons:4", "match:1", "read:2"]);
    expect(d.lines[0].match.source).toBe("memory");
    expect(draft("M-504", { 1: { sku: "710-3352", confirmed: true }, 2: { confirmed: true }, 4: { qty: 104 } }).status).toBe("ready");
  });
  it("holds Delvaux's forwarded order as a duplicate of SO-24112", () => {
    const d = draft("M-507");
    expect(check(d, "duplicate")!.title).toBe("Already booked as SO-24112");
  });
  it("quotes Harper in full cartons with the volume price", () => {
    const q = draft("M-506");
    expect(q.lines[0].qty).toBe(2004);
    expect(q.lines[0].volume).toBe(true);
    expect(q.lines[0].price).toBe(3.07);
    expect(q.checks.some((c) => c.id.startsWith("risk:2"))).toBe(true); // curtain lights partly on the mismatched container
    expect(q.checks.some((c) => c.id === "credit" || c.id.startsWith("cartons"))).toBe(false);
  });
});

describe("the delay cascade", () => {
  it("finds the five orders on MSKU4821930, in five languages", () => {
    const ships = delayed("SH-1001", "2027-01-09");
    const before = allocateOrders(supply(products, baseShipments, checksOf(baseShipments), TODAY), bookedOrders).lines;
    const after = allocateOrders(supply(products, ships, checksOf(ships), TODAY), bookedOrders).lines;
    const hit = delayImpact(bookedOrders, before, after, customers);
    expect(hit.map((h) => h.order.id)).toEqual(["SO-24091", "SO-24097", "SO-24104", "SO-24109", "SO-24112"]);
    expect(new Set(hit.map((h) => h.customer.lang)).size).toBe(5);
    const nl = hit.find((h) => h.order.id === "SO-24091")!;
    expect(nl.moved[0]).toMatchObject({ sku: "482-1190", from: "2026-12-28", to: "2027-01-15" });
    expect(nl.stockAhead).toBe(true);
  });
});

describe("ordering rhythm", () => {
  it("flags Gruber as late and Harper as shrinking, nobody else", () => {
    const sig = Object.fromEntries(customers.map((c) => [c.short, rhythm(c.history, TODAY).signal]));
    expect(sig).toEqual({ Müller: null, Brandt: null, Lefèvre: null, Delvaux: null, "De Vries": null, Nowak: null, "Harper & Lane": "shrinking", Gruber: "late" });
  });
});
