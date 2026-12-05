// The rules engine: plain code, no AI. Every flag carries its reason and the money at stake.
import type { CheckResult, Doc, DocType, Rule, RuleKind, Shipment, ShipmentStatus, Supplier } from "../types";
import { priceHistory } from "../data/shipments";
import { eur, pct, num } from "./format";

const CORE: [DocType, string][] = [["INVOICE", "Commercial invoice"], ["PACKING_LIST", "Packing list"], ["BL", "Bill of lading"]];

export const docOf = (s: Shipment, t: DocType): Doc | undefined => s.docs.find((d) => d.type === t);

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

// Supplier-specific rule beats the all-suppliers rule; no rule means zero tolerance.
export function ruleFor(kind: RuleKind, supplierId: string, rules: Rule[]): Rule | undefined {
  const active = rules.filter((r) => r.active && r.kind === kind);
  return active.find((r) => r.supplierId === supplierId) ?? active.find((r) => r.supplierId === null);
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function runChecks(s: Shipment, rules: Rule[], all: Shipment[]): CheckResult[] {
  const out: CheckResult[] = [];
  const po = docOf(s, "PO")!;
  const inv = docOf(s, "INVOICE");
  const pl = docOf(s, "PACKING_LIST");
  const bl = docOf(s, "BL");
  const gr = docOf(s, "GOODS_RECEIPT");
  const firstSeen = (...ds: (Doc | undefined)[]) => ds.filter(Boolean).map((d) => d!.received).sort().at(-1);

  // Required documents and certificates
  const missing = CORE.filter(([t]) => !docOf(s, t)).map(([, label]) => label);
  const certs = s.docs.filter((d) => d.type === "CERTIFICATE").map((d) => d.certType);
  const missingCerts = s.requiredCerts.filter((c) => !certs.includes(c));
  out.push(missing.length || missingCerts.length
    ? { id: "documents", kind: "documents", status: "fail", eur: 0, refs: [],
        title: `Missing: ${[...missing, ...missingCerts].join(", ")}`,
        detail: missingCerts.length
          ? `${missingCerts.join(", ")} is required for these products before they can be sold. Not received from the supplier.`
          : `Needed to check the shipment before it lands. Not received from the supplier.`,
        foundOn: firstSeen(inv, pl, bl) }
    : { id: "documents", kind: "documents", status: "pass", eur: 0, refs: [], title: "All required documents received",
        detail: `Invoice, packing list, bill of lading${s.requiredCerts.length ? " and certificates" : ""} are on file.` });

  // Price: invoice unit price vs PO price
  if (inv) {
    const rule = ruleFor("price", s.supplierId, rules);
    const tol = rule?.tolerancePct ?? 0;
    po.lines.forEach((p, i) => {
      const il = inv.lines.find((l) => l.sku === p.sku);
      if (!il || il.unitPrice === undefined || p.unitPrice === undefined) return;
      const diff = (il.unitPrice - p.unitPrice) / p.unitPrice;
      const money = r2((il.unitPrice - p.unitPrice) * il.qty);
      const overTol = Math.abs(diff) * 100 > tol + 1e-9;
      const overCap = rule?.maxEur != null && Math.abs(money) > rule.maxEur;
      if (Math.abs(diff) < 1e-9) return;
      const ii = inv.lines.indexOf(il);
      out.push({ id: `price:${p.sku}`, kind: "price", status: overTol || overCap ? "fail" : "pass", eur: Math.abs(money),
        title: overTol || overCap ? `Price above purchase order: ${p.description}` : `Price difference within tolerance: ${p.description}`,
        detail: `${eur(il.unitPrice)} invoiced vs ${eur(p.unitPrice)} agreed (${pct(diff)}) on ${num(il.qty)} units = ${eur(money)}. Tolerance ${tol}%${rule ? ` (rule: “${rule.text}”)` : ""}.`,
        refs: [{ docType: "PO", field: `line:${i}:unitPrice` }, { docType: "INVOICE", field: `line:${ii}:unitPrice` }],
        foundOn: inv.received });
    });

    // Totals: lines add up to the stated total
    const sum = r2(inv.lines.reduce((a, l) => a + l.qty * (l.unitPrice ?? 0), 0));
    if (inv.total !== undefined && Math.abs(sum - inv.total) > 0.01)
      out.push({ id: "totals", kind: "totals", status: "fail", eur: Math.abs(r2(inv.total - sum)), refs: [{ docType: "INVOICE", field: "total" }],
        title: "Invoice total doesn't add up", detail: `Lines add up to ${eur(sum)}; invoice states ${eur(inv.total)}.`, foundOn: inv.received });
  }

  // Quantity: invoiced vs packed (at sea) or vs received (after arrival)
  if (inv) {
    const rule = ruleFor("quantity", s.supplierId, rules);
    const tol = rule?.tolerancePct ?? 0;
    const against = gr ?? pl;
    inv.lines.forEach((il, ii) => {
      const p = po.lines.find((l) => l.sku === il.sku);
      const al = against?.lines.find((l) => l.sku === il.sku);
      if (!against || !al) {
        out.push({ id: `qty:${il.sku}`, kind: "quantity", status: "pending", eur: 0, refs: [],
          title: `Quantity check waiting: ${il.description}`, detail: "Waiting for the packing list or the warehouse count." });
        return;
      }
      const short = il.qty - al.qty;
      const diff = short / il.qty;
      const money = r2(short * (il.unitPrice ?? p?.unitPrice ?? 0));
      const where = gr ? "counted at the warehouse" : "on the packing list";
      const ai = against.lines.indexOf(al);
      if (short === 0) {
        out.push({ id: `qty:${il.sku}`, kind: "quantity", status: "pass", eur: 0, refs: [],
          title: `Quantity matches: ${il.description}`, detail: `${num(il.qty)} invoiced, ${num(al.qty)} ${where}.` });
      } else {
        const fail = Math.abs(diff) * 100 > tol + 1e-9;
        out.push({ id: `qty:${il.sku}`, kind: "quantity", status: fail ? "fail" : "pass", eur: Math.abs(money),
          title: short > 0 ? `${gr ? "Received" : "Packed"} fewer than invoiced: ${il.description}` : `More ${gr ? "received" : "packed"} than invoiced: ${il.description}`,
          detail: `${num(il.qty)} invoiced, ${num(al.qty)} ${where}: ${num(Math.abs(short))} units ${short > 0 ? "short" : "over"} = ${eur(Math.abs(money))}.`,
          refs: [{ docType: "INVOICE", field: `line:${ii}:qty` }, { docType: against.type, field: `line:${ai}:qty` }],
          foundOn: gr ? gr.received : firstSeen(inv, pl) });
      }
      if (p && il.qty > p.qty)
        out.push({ id: `over:${il.sku}`, kind: "quantity", status: "fail", eur: r2((il.qty - p.qty) * (il.unitPrice ?? 0)),
          title: `Invoiced more than ordered: ${il.description}`, detail: `${num(p.qty)} ordered, ${num(il.qty)} invoiced.`,
          refs: [{ docType: "PO", field: `line:${po.lines.indexOf(p)}:qty` }, { docType: "INVOICE", field: `line:${ii}:qty` }], foundOn: inv.received });
    });
  }

  // Identity: the same container everywhere
  const withBox = [inv, pl, bl].filter((d): d is Doc => !!d?.containerNo);
  if (withBox.length >= 2) {
    const values = [...new Set(withBox.map((d) => d.containerNo))];
    out.push(values.length > 1
      ? { id: "identity", kind: "identity", status: "fail", eur: 0, foundOn: firstSeen(...withBox),
          title: "Container number doesn't match across documents",
          detail: withBox.map((d) => `${label(d.type)}: ${d.containerNo}`).join(" · ") + ". Customs and the terminal go by the bill of lading.",
          refs: withBox.map((d) => ({ docType: d.type, field: "containerNo" })) }
      : { id: "identity", kind: "identity", status: "pass", eur: 0, refs: [], title: "Container number matches",
          detail: `${values[0]} on ${withBox.map((d) => label(d.type).toLowerCase()).join(", ")}.` });
  }

  // Weight: packing list vs bill of lading, 5% band
  if (pl?.grossKg && bl?.grossKg) {
    const diff = (bl.grossKg - pl.grossKg) / pl.grossKg;
    out.push(Math.abs(diff) > 0.05
      ? { id: "weight", kind: "weight", status: "fail", eur: 0, foundOn: firstSeen(pl, bl),
          title: "Gross weight differs between documents",
          detail: `Packing list ${num(pl.grossKg)} kg vs bill of lading ${num(bl.grossKg)} kg (${pct(diff)}). Over 5% can mean missing or extra goods, or a customs query.`,
          refs: [{ docType: "PACKING_LIST", field: "grossKg" }, { docType: "BL", field: "grossKg" }] }
      : { id: "weight", kind: "weight", status: "pass", eur: 0, refs: [], title: "Gross weight consistent",
          detail: `${num(pl.grossKg)} kg packed, ${num(bl.grossKg)} kg on the bill of lading.` });
  }

  // Duplicate: same supplier, same lines and total as an earlier invoice
  if (inv) {
    const key = (d: Doc) => `${d.total}|${d.lines.map((l) => `${l.sku}x${l.qty}@${l.unitPrice}`).join(",")}`;
    const earlier = all.find((o) => o.id !== s.id && o.supplierId === s.supplierId &&
      (() => { const oi = docOf(o, "INVOICE"); return oi && oi.received < inv.received && (oi.number === inv.number || key(oi) === key(inv)); })());
    if (earlier) {
      const oi = docOf(earlier, "INVOICE")!;
      out.push({ id: "duplicate", kind: "duplicate", status: "fail", eur: inv.total ?? 0, foundOn: inv.received,
        title: "Possible duplicate invoice",
        detail: `Same lines and total (${eur(inv.total ?? 0)}) as invoice ${oi.number} on ${earlier.poNumber}${earlier.booked ? ", already booked" : ""}. New invoice number ${inv.number}.`,
        refs: [{ docType: "INVOICE", field: "number" }, { docType: "INVOICE", field: "total" }] });
    }
  }

  // Price creep: small rises that each pass tolerance
  if (inv) for (const il of inv.lines) {
    const hist = priceHistory[`${s.supplierId}:${il.sku}`];
    if (!hist || il.unitPrice === undefined) continue;
    const series = [...hist.map((h) => h.price), il.unitPrice];
    const rises = series.slice(1).filter((p, i) => p > series[i]).length;
    if (rises >= 4) {
      const total = (il.unitPrice - series[0]) / series[0];
      out.push({ id: `creep:${il.sku}`, kind: "priceCreep", status: "warn", eur: r2((il.unitPrice - series[0]) * il.qty),
        title: `Price creeping up: ${il.description}`,
        detail: `Up ${rises} orders in a row, from ${eur(series[0], 3)} to ${eur(il.unitPrice, 3)} (${pct(total)}) since ${hist[0].date.slice(0, 7)}. Each rise passed tolerance; together they cost ${eur((il.unitPrice - series[0]) * il.qty)} on this order.`,
        refs: [{ docType: "INVOICE", field: `line:${inv.lines.indexOf(il)}:unitPrice` }], foundOn: inv.received });
    }
  }
  return out;
}

export function label(t: DocType): string {
  return { PO: "Purchase order", INVOICE: "Invoice", PACKING_LIST: "Packing list", BL: "Bill of lading", CERTIFICATE: "Certificate", GOODS_RECEIPT: "Goods receipt" }[t];
}

export function shipmentStatus(s: Shipment, checks: CheckResult[], today: string): ShipmentStatus {
  if (s.booked) return "booked";
  if (CORE.some(([t]) => !docOf(s, t))) return "docs-missing";
  if (checks.some((c) => c.status === "fail")) return "needs-attention";
  if (docOf(s, "GOODS_RECEIPT")) return "matched";
  return daysBetween(today, s.eta) <= 7 ? "arriving" : "at-sea";
}

// Plain-language rule → precise rule. Understands e.g.
// "Accept price differences up to 1% for Ningbo Homeware, but flag anything over €500".
export function parseRule(text: string, suppliers: Supplier[]): Omit<Rule, "id" | "active"> | { error: string } {
  const t = text.trim();
  if (!t) return { error: "Write the rule in a sentence first." };
  const kind: RuleKind | null = /price/i.test(t) ? "price" : /quantit|units|cartons/i.test(t) ? "quantity" : null;
  if (!kind) return { error: "Say whether the rule is about price or quantity differences." };
  const m = t.match(/(-?\d+(?:[.,]\d+)?)\s*(%|percent)/i);
  if (!m) return { error: "Give the tolerance as a percentage, for example “up to 2%”." };
  const tolerancePct = Number(m[1].replace(",", "."));
  if (!Number.isFinite(tolerancePct) || tolerancePct < 0 || tolerancePct > 50)
    return { error: "The tolerance must be between 0% and 50%." };
  const lower = t.toLowerCase();
  const sup = suppliers.find((s) => lower.includes(s.short.toLowerCase()) || lower.includes(s.name.toLowerCase()));
  const cap = t.match(/(?:over|above|more than)\s*€\s?(\d[\d.,]*)/i);
  const maxEur = cap ? Number(cap[1].replace(/[.,](?=\d{3}\b)/g, "").replace(",", ".")) : null;
  if (maxEur !== null && !Number.isFinite(maxEur)) return { error: "I couldn't read the euro amount." };
  return { text: t, kind, supplierId: sup?.id ?? null, tolerancePct, maxEur };
}
