import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useDesk } from "../store";
import { useSales } from "../sales/store";
import { config } from "../config";
import { eur0, num } from "../engine/format";
import { supplierById } from "../data/suppliers";
import { customerById } from "../sales/data";
import { openPos, plannerLedger, planItems } from "./data";
import { addDays, buildActions, planAll, poDrafts, seasonRow, type Env } from "./engine";
import type { Buyer, OpenPo, PlanAction } from "./types";

export interface Decision { id: string; kind: PlanAction["kind"]; buyer: Buyer; title: string; eur: number; eurLabel: string; at: string }

const now = () => new Date().toTimeString().slice(0, 5);
const COUNTRY_DESK: Record<string, string> = { Germany: "German desk", Austria: "German desk", France: "French desk", Belgium: "Benelux desk", Netherlands: "Benelux desk", Poland: "Polish field sales", "United Kingdom": "UK desk" };

function usePlannerState() {
  const desk = useDesk();
  const sales = useSales();
  const today = config.today;
  const [adj, setAdj] = useState<Record<string, number>>({});
  const [placed, setPlaced] = useState<OpenPo[]>([]);
  const [shift, setShift] = useState<Record<string, number>>({});
  const [decided, setDecided] = useState<Decision[]>([]);
  const [buyer, setBuyer] = useState<Buyer | "all">("all");

  const pos = useMemo(() => [...openPos.map((p) => (shift[p.po] ? { ...p, ready: addDays(p.ready, 7 * shift[p.po]) } : p)), ...placed], [shift, placed]);
  const env: Env = useMemo(() => ({ items: planItems, shipments: desk.shipments, checks: desk.checks, orders: sales.orders, pos, today, adj }),
    [desk.shipments, desk.checks, sales.orders, pos, today, adj]);

  const derived = useMemo(() => {
    const plans = planAll(env);
    const rows = plans.filter((p) => p.item.season === "christmas").map((p) => seasonRow(p, plans));
    const done = new Set(decided.map((d) => d.id));
    // Postponing applies to POs from the ERP only; a PO placed today is not moved again.
    const actions = buildActions(plans, rows, pos.filter((p) => !shift[p.po] && !placed.includes(p))).filter((a) => !done.has(a.id));
    // Connected alert: what the container delays reported to the inbound desk do to stock.
    const delayed = Object.keys(desk.delays);
    let risks: { sku: string; extra: number; eur: number; shipId: string }[] = [];
    if (delayed.length) {
      const before = planAll({ ...env, shipments: desk.shipments.map((s) => (desk.delays[s.id] ? { ...s, eta: desk.delays[s.id].from } : s)) });
      risks = plans.flatMap((p, i) => {
        const extra = p.shortUnits13 - before[i].shortUnits13;
        const ship = p.arrivals.find((a) => a.ship && desk.delays[a.ship]);
        return extra > 100 && ship ? [{ sku: p.item.sku, extra, eur: Math.round(extra * p.price), shipId: ship.ship! }] : [];
      });
    }
    return { plans, rows, actions, risks };
  }, [env, decided, desk.delays, desk.shipments, pos, shift, placed]);

  const plan = (sku: string) => derived.plans.find((p) => p.item.sku === sku)!;
  const log = (a: PlanAction, eur = a.eur) =>
    setDecided((d) => [{ id: a.id, kind: a.kind, buyer: a.buyer, title: a.title, eur, eurLabel: a.eurLabel, at: now() }, ...d]);

  function approve(a: PlanAction) {
    switch (a.kind) {
      case "reorder": {
        const d = poDrafts(derived.plans).find((x) => x.supplierId === a.supplierId)!;
        const n = `4500-${18820 + placed.length}`;
        setPlaced((p) => [...p, ...d.lines.map((l) => ({ po: n, sku: l.sku, qty: l.qty, ready: addDays(today, Math.round(plan(l.sku).leadWeeks * 7)), shipped: false as const }))]);
        log(a);
        return desk.notify(`PO ${n} to ${supplierById(d.supplierId).short} drafted in the ERP: ${d.lines.length} lines, ${d.containers} container${d.containers > 1 ? "s" : ""} ${Math.round(d.fill * 100)}% full.`);
      }
      case "postpone":
        setShift((s) => ({ ...s, [a.po!]: a.weeks! }));
        log(a);
        return desk.notify(`PO ${a.po} moved ${a.weeks} weeks: ${eur0(a.eur)} stays in the bank longer. The supplier gets the new date.`);
      case "markdown":
      case "clear":
        log(a);
        return desk.notify(a.kind === "clear" ? "Offer to the stock buyer approved. Finance sees the write-down before it goes out." : "Markdown approved. The sales desks quote the new price from today.");
      case "push": {
        const who = a.push!.customers;
        desk.addPush({ sku: a.sku!, name: plan(a.sku!).item.name, countries: a.push!.countries, customers: who.map((x) => ({ id: x.customerId, qty: x.qty })), eur: a.eur, at: now() });
        log(a);
        const desks = [...new Set(who.map((x) => COUNTRY_DESK[customerById(x.customerId).country]))];
        return desk.notify(`Push list sent to the ${desks.join(" and ")}: ${who.length} customers, ${num(who.reduce((s, x) => s + x.qty, 0))} units.`);
      }
    }
  }

  const caught = plannerLedger.filter((l) => l.date >= "2026-12-01").reduce((a, l) => a + l.eur, 0) + decided.reduce((a, d) => a + d.eur, 0);

  return {
    ...derived, today, adj, pos, decided, buyer, caught, ledger: plannerLedger,
    plan, approve, setBuyer,
    setAdj: (sku: string, pct: number) => {
      setAdj((x) => ({ ...x, [sku]: pct }));
      desk.notify(pct ? `Forecast for ${plan(sku).item.name} ${pct > 0 ? "+" : ""}${pct}%. Logged with your name; we'll show whether it helped.` : "Back to the statistical forecast.");
    },
    sendBrief: (b: Buyer, n: number, eur: number) => desk.notify(`Monday brief sent to ${b}: ${n} actions worth ${eur0(eur)}.`),
  };
}

type Planner = ReturnType<typeof usePlannerState>;
const Ctx = createContext<Planner | null>(null);
export function PlannerProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={usePlannerState()}>{children}</Ctx.Provider>;
}
export const usePlanner = () => useContext(Ctx)!;
