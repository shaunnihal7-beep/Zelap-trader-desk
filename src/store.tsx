import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Chase, CheckResult, Rule, Shipment, ShipmentStatus } from "./types";
import { baseShipments } from "./data/shipments";
import { initialChases, initialRules } from "./data/history";
import { runChecks, shipmentStatus } from "./engine/checks";
import { config } from "./config";

export interface Claim { shipmentId: string; eur: number; on: string }
export interface Delay { from: string; to: string; days: number }
// A push list from the planner to the country desks: customers who bought an item last season and haven't reordered.
export interface Push { sku: string; name: string; countries: string[]; customers: { id: string; qty: number }[]; eur: number; at: string }

function useDeskState() {
  const [rules, setRules] = useState<Rule[]>(initialRules);
  const [extra, setExtra] = useState<Shipment[]>([]);
  const [booked, setBooked] = useState<string[]>([]);
  const [accepted, setAccepted] = useState<Record<string, string[]>>({});
  const [chases, setChases] = useState<Chase[]>(initialChases);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  // Container delays reported by a supplier or carrier: the new ETA flows into every tool.
  const [delays, setDelays] = useState<Record<string, Delay>>({});
  const [pushes, setPushes] = useState<Push[]>([]);

  const shipments = useMemo(
    () => [...extra, ...baseShipments].map((s) => ({ ...s, booked: s.booked || booked.includes(s.id), eta: delays[s.id]?.to ?? s.eta })),
    [extra, booked, delays],
  );

  // Recomputed whenever a rule changes, so a new rule changes results everywhere at once.
  const checks = useMemo(() => {
    const m = new Map<string, CheckResult[]>();
    for (const s of shipments) {
      const acc = accepted[s.id] ?? [];
      m.set(s.id, runChecks(s, rules, shipments).map((c) => (acc.includes(c.id) && c.status === "fail" ? { ...c, status: "accepted" as const } : c)));
    }
    return m;
  }, [shipments, rules, accepted]);

  const status = useMemo(() => {
    const m = new Map<string, ShipmentStatus>();
    for (const s of shipments) m.set(s.id, shipmentStatus(s, checks.get(s.id)!, config.today));
    return m;
  }, [shipments, checks]);

  const notify = (msg: string) => { setToast(msg); window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3200); };

  return {
    rules, shipments, checks, status, chases, claims, toast, delays, pushes,
    setRules, notify,
    addShipment: (s: Shipment) => setExtra((x) => (x.some((e) => e.id === s.id) ? x : [s, ...x])),
    book: (id: string) => setBooked((b) => [...b, id]),
    accept: (shipmentId: string, checkId: string) => setAccepted((a) => ({ ...a, [shipmentId]: [...(a[shipmentId] ?? []), checkId] })),
    addChase: (c: Chase) => setChases((cs) => [c, ...cs]),
    addClaim: (c: Claim) => setClaims((cs) => [...cs, c]),
    addPush: (p: Push) => setPushes((ps) => (ps.some((x) => x.sku === p.sku) ? ps : [...ps, p])),
    delay: (id: string, days: number) => setDelays((d) => {
      if (d[id]) return d;
      const from = [...extra, ...baseShipments].find((s) => s.id === id)!.eta;
      return { ...d, [id]: { from, to: new Date(Date.parse(from) + days * 86_400_000).toISOString().slice(0, 10), days } };
    }),
  };
}

type Desk = ReturnType<typeof useDeskState>;
const Ctx = createContext<Desk | null>(null);

export function DeskProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={useDeskState()}>{children}</Ctx.Provider>;
}

export const useDesk = () => useContext(Ctx)!;
