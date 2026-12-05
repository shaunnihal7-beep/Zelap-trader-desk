import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useDesk } from "../store";
import { config } from "../config";
import { eur } from "../engine/format";
import { bookedOrders as initialOrders, customers as baseCustomers, messages, productBySku, products, salesLedger } from "./data";
import { allocateOrders, autopilotOk, buildDraft, delayImpact, supply, type Ctx } from "./engine";
import { LANG_NAME } from "./drafts";
import type { Action, Alias, BookedOrder, Customer, Draft, LineEdit, Message, OrderFlags } from "./types";

export type InboxStatus = "needs-attention" | "ready" | "autopilot" | "booked" | "duplicate" | "answered" | "quoted";
export type Handled =
  | { kind: "booked"; so: string; at: string; draft: Draft; split: boolean }
  | { kind: "duplicate"; of: string; at: string }
  | { kind: "answered"; at: string }
  | { kind: "quoted"; at: string; number: string };
export interface Item { m: Message; c: Customer; draft?: Draft; status: InboxStatus; handled?: Handled; auto?: BookedOrder }
export interface LedgerEvent { customer: string; what: string; eur: number }

const now = () => new Date().toTimeString().slice(0, 5);
const toLines = (d: Draft) => d.lines.map((l) => ({ sku: l.sku!, qty: l.qty, price: l.price }));

function useSalesState() {
  const desk = useDesk();
  const today = config.today;
  const [edits, setEdits] = useState<Record<string, Record<number, LineEdit>>>({});
  const [flags, setFlags] = useState<Record<string, OrderFlags>>({});
  const [handled, setHandled] = useState<Record<string, Handled>>({});
  const [learned, setLearned] = useState<Record<string, Record<string, Alias>>>({});
  const [autopilotOn, setAutopilotOn] = useState<Record<string, boolean>>(() => Object.fromEntries(baseCustomers.map((c) => [c.id, c.autopilot])));
  const [sentDelays, setSentDelays] = useState<string[]>([]);
  const [knownDelays, setKnownDelays] = useState<Record<string, string[]>>({}); // per order: delays already known when it was booked
  const [events, setEvents] = useState<LedgerEvent[]>([]);

  const customers = useMemo(
    () => baseCustomers.map((c) => ({ ...c, autopilot: autopilotOn[c.id], aliases: { ...c.aliases, ...learned[c.id] } })),
    [autopilotOn, learned],
  );
  const batches = useMemo(() => supply(products, desk.shipments, desk.checks, today), [desk.shipments, desk.checks, today]);

  const derived = useMemo(() => {
    const cust = (id: string) => customers.find((c) => c.id === id)!;
    const byMsg = (id: string) => messages.find((m) => m.id === id)!;
    const session: BookedOrder[] = Object.entries(handled).flatMap(([id, h]) => h.kind === "booked"
      ? [{ id: h.so, customerId: byMsg(id).customerId, ref: byMsg(id).ref ?? "", bookedOn: today, lines: toLines(h.draft), split: h.split }] : []);
    const base = [...initialOrders, ...session];

    // Pass 1: the autopilot lane books what needs no person; its reservations come before the rest.
    const ctx1: Ctx = { products, pool: allocateOrders(batches, base).pool, orders: base, shipments: desk.shipments, today };
    const autoDrafts = new Map<string, { d: Draft; o: BookedOrder }>();
    messages.filter((m) => m.purpose === "order" && !handled[m.id]).forEach((m, k) => {
      const c = cust(m.customerId);
      const d = buildDraft(m, c, ctx1, edits[m.id], flags[m.id]);
      if (autopilotOk(d, c))
        autoDrafts.set(m.id, { d, o: { id: m.autoSo ?? `SO-${24150 + k}`, customerId: c.id, ref: m.ref ?? "", bookedOn: today, lines: toLines(d) } });
    });
    const orders = [...base, ...[...autoDrafts.values()].map((a) => a.o)];
    const { pool, lines: alloc } = allocateOrders(batches, orders);
    const ctx: Ctx = { ...ctx1, pool, orders };

    const items: Item[] = messages.map((m): Item => {
      const c = cust(m.customerId), h = handled[m.id], a = autoDrafts.get(m.id);
      if (h) return { m, c, handled: h, status: h.kind, draft: h.kind === "booked" ? h.draft : undefined };
      if (a) return { m, c, draft: a.d, status: "autopilot", auto: a.o };
      if (m.purpose === "status") return { m, c, status: "ready" };
      const d = buildDraft(m, c, ctx, edits[m.id], flags[m.id]);
      return { m, c, draft: d, status: m.purpose === "quote" ? "ready" : d.status };
    }).sort((x, y) => y.m.receivedAt.localeCompare(x.m.receivedAt));

    // The delay cascade: promise every order again with the old ETAs and compare.
    const shipsBefore = desk.shipments.map((s) => (desk.delays[s.id] ? { ...s, eta: desk.delays[s.id].from } : s));
    const before = allocateOrders(supply(products, shipsBefore, desk.checks, today), orders).lines;
    const impacts = delayImpact(orders, before, alloc, customers)
      .map((i) => ({ ...i, moved: i.moved.filter((l) => l.ships.some((s) => desk.delays[s.id] && !(knownDelays[i.order.id] ?? []).includes(s.id))) }))
      .filter((i) => i.moved.length);
    return { items, orders, alloc, impacts, ctx };
  }, [customers, batches, handled, edits, flags, desk.shipments, desk.delays, desk.checks, knownDelays, today]);

  const nextSo = `SO-${24118 + Object.values(handled).filter((h) => h.kind === "booked").length}`;
  const item = (id: string) => derived.items.find((i) => i.m.id === id)!;
  const setEdit = (id: string, line: number, e: LineEdit) =>
    setEdits((x) => ({ ...x, [id]: { ...x[id], [line]: { ...x[id]?.[line], ...e } } }));
  const learn = (c: Customer, said: string, sku: string) =>
    setLearned((x) => ({ ...x, [c.id]: { ...x[c.id], [said.trim().toLowerCase()]: { sku, on: today, by: "you" } } }));
  const log = (e: LedgerEvent[]) => { if (e.length) setEvents((x) => [...x, ...e]); };

  function apply(id: string, a: Action) {
    const it = item(id);
    const l = "line" in a ? it.draft!.lines[a.line] : undefined;
    switch (a.type) {
      case "confirm":
        setEdit(id, a.line, { confirmed: true });
        return desk.notify(`Confirmed ${l!.qty} × ${l!.product!.name}. Logged with your name.`);
      case "pick":
        setEdit(id, a.line, { sku: a.sku, confirmed: true });
        learn(it.c, l!.raw.text, a.sku);
        return desk.notify(`Learned: ${it.c.short} writes “${l!.raw.text}” for ${a.sku}. Next time it matches by itself.`);
      case "qty":
        setEdit(id, a.line, { qty: a.qty });
        return desk.notify(`Rounded to ${a.qty} (full cartons).`);
      case "price":
        setEdit(id, a.line, { price: a.price, priceAccepted: false });
        return desk.notify(`Agreed price ${eur(a.price)} applied. The confirmation will show it.`);
      case "acceptPrice":
        setEdit(id, a.line, { priceAccepted: true });
        return desk.notify("Customer's price accepted and logged with your name.");
      case "substitute":
        setEdit(id, a.line, { sku: a.sku });
        return desk.notify(`Substitute offered: ${productBySku(a.sku).name}.`);
      case "split":
        setFlags((f) => ({ ...f, [id]: { ...f[id], split: true } }));
        return desk.notify("Split delivery: what's in stock goes now, the rest as it lands.");
      case "release":
        setFlags((f) => ({ ...f, [id]: { ...f[id], released: true } }));
        return desk.notify("Credit hold released by finance. Logged with the approver's name.");
      case "duplicate":
        setHandled((h) => ({ ...h, [id]: { kind: "duplicate", of: a.so, at: now() } }));
        log([{ customer: it.c.short, what: "Duplicate order held", eur: it.draft!.total }]);
        return desk.notify(`Held as a duplicate of ${a.so}. Status reply sent in ${LANG_NAME[it.c.lang]}.`);
    }
  }

  function book(id: string) {
    const it = item(id), d = it.draft!;
    const so = nextSo;
    setHandled((h) => ({ ...h, [id]: { kind: "booked", so, at: now(), draft: d, split: !!flags[id]?.split } }));
    setKnownDelays((k) => ({ ...k, [so]: Object.keys(desk.delays) }));
    log(d.lines.flatMap((l) => [
      ...(l.rounded ? [{ customer: it.c.short, what: "Rounded to full cartons", eur: (l.qty - l.raw.qty) * l.price }] : []),
      ...(l.raw.price !== undefined && !l.substituteFor && l.price !== l.raw.price ? [{ customer: it.c.short, what: "Price on order below agreement, corrected", eur: (l.price - l.raw.price) * l.qty }] : []),
      ...(l.substituteFor ? [{ customer: it.c.short, what: "Substitute offered for a sold-out item", eur: l.qty * l.price }] : []),
    ]));
    desk.notify(`${so} booked in the ERP. Confirmation sent in ${LANG_NAME[it.c.lang]}.`);
  }

  return {
    ...derived, customers, today, events, sentDelays, nextSo,
    history: salesLedger,
    item, apply, book,
    answer: (id: string) => { setHandled((h) => ({ ...h, [id]: { kind: "answered", at: now() } })); desk.notify(`Reply sent in ${LANG_NAME[item(id).c.lang]}.`); },
    sendQuote: (id: string, number: string) => { setHandled((h) => ({ ...h, [id]: { kind: "quoted", at: now(), number } })); desk.notify(`Quote ${number} sent to ${item(id).c.short}.`); },
    sendDelays: (shipId: string, n: number, langs: number) => { setSentDelays((s) => [...s, shipId]); desk.notify(`${n} delay messages sent in ${langs} languages, before anyone had to ask.`); },
    setAutopilot: (cid: string, on: boolean) => setAutopilotOn((a) => ({ ...a, [cid]: on })),
  };
}

type Sales = ReturnType<typeof useSalesState>;
const Ctx_ = createContext<Sales | null>(null);
export function SalesProvider({ children }: { children: ReactNode }) {
  return <Ctx_.Provider value={useSalesState()}>{children}</Ctx_.Provider>;
}
export const useSales = () => useContext(Ctx_)!;
