import { describe, expect, it } from "vitest";
import { parseRule, runChecks, shipmentStatus } from "./checks";
import { baseShipments, intakeShipment } from "../data/shipments";
import { suppliers } from "../data/suppliers";
import type { Rule } from "../types";

const rules: Rule[] = [
  { id: "R1", text: "Accept price differences up to 1%", kind: "price", supplierId: null, tolerancePct: 1, maxEur: null, active: true },
];
const all = [...baseShipments, intakeShipment];
const sh = (id: string) => all.find((s) => s.id === id)!;
const check = (id: string, checkId: string, r = rules) => runChecks(sh(id), r, all).find((c) => c.id === checkId);

describe("rules engine", () => {
  it("flags a 3.9% price rise at 1% tolerance, with the money", () => {
    const c = check("SH-1001", "price:482-1173")!;
    expect(c.status).toBe("fail");
    expect(c.detail).toContain("€2.14 invoiced vs €2.06 agreed (+3.9%)");
    expect(c.eur).toBe(480);
  });

  it("a supplier-specific 5% rule clears it", () => {
    const r = [...rules, { ...rules[0], id: "R2", supplierId: "S1", tolerancePct: 5 }];
    expect(check("SH-1001", "price:482-1173", r)!.status).toBe("pass");
  });

  it("finds 2 cartons short on the packing list", () => {
    const c = check("SH-1001", "qty:482-1173")!;
    expect(c.status).toBe("fail");
    expect(c.detail).toContain("50 units short");
  });

  it("flags a transposed container number", () => {
    expect(check("SH-1002", "identity")!.status).toBe("fail");
  });

  it("flags a missing food-contact certificate", () => {
    expect(check("SH-1003", "documents")!.title).toContain("Food contact");
  });

  it("flags the duplicate on the later invoice only", () => {
    expect(check("SH-1007", "duplicate")?.status).toBe("fail");
    expect(check("SH-0998", "duplicate")).toBeUndefined();
  });

  it("keeps quantity pending without a packing list or receipt", () => {
    expect(check("SH-1004", "qty:615-4402")!.status).toBe("pending");
    expect(shipmentStatus(sh("SH-1004"), runChecks(sh("SH-1004"), rules, all), "2026-12-03")).toBe("docs-missing");
  });

  it("warns on price creep that passed tolerance each time", () => {
    expect(check("SH-1008", "creep:530-2241")!.status).toBe("warn");
  });

  it("compares with the warehouse count after arrival", () => {
    const c = check("SH-1012", "qty:482-0902")!;
    expect(c.status).toBe("fail");
    expect(c.detail).toContain("counted at the warehouse");
  });

  it("clean shipments pass", () => {
    const s = sh("SH-1009");
    expect(shipmentStatus(s, runChecks(s, rules, all), "2026-12-03")).toBe("at-sea");
  });
});

describe("plain-language rules", () => {
  it("parses supplier, tolerance and cap", () => {
    expect(parseRule("Accept price differences up to 1% for Ningbo Homeware, but always flag anything over €500 in total", suppliers))
      .toEqual(expect.objectContaining({ kind: "price", supplierId: "S1", tolerancePct: 1, maxEur: 500 }));
  });
  it("rejects negative or missing tolerances", () => {
    expect(parseRule("price differences up to -2%", suppliers)).toHaveProperty("error");
    expect(parseRule("price differences are fine", suppliers)).toHaveProperty("error");
    expect(parseRule("allow 2% for everything", suppliers)).toHaveProperty("error");
  });
});
