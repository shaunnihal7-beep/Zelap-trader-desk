// One customer message: the original on the left, the checked draft (order, reply or quote) on the right.
import { useState, type ReactNode } from "react";
import { ArrowLeft, Bot, Languages, Send, ShieldCheck } from "lucide-react";
import { useNav } from "../../App";
import { useDesk } from "../../store";
import { useSales, type Item } from "../store";
import { config } from "../../config";
import { day, eur, num } from "../../engine/format";
import { CheckIcon } from "../../components/ui";
import { Drawer } from "../../components/Drawers";
import { deliveryOf, lineDate } from "../engine";
import { confirmationMail, quoteMail, statusMail, LANG_NAME, type MailLine } from "../drafts";
import { productBySku } from "../data";
import { ChannelIcon, Conf, InboxBadge, LangPill, MailPreview, PURPOSE, SOURCE, Signal, When } from "../ui";
import type { BookedOrder, Draft, DraftLine, Message, SalesCheck } from "../types";

const RANK = { fail: 0, warn: 1, accepted: 2, pass: 3 } as const;
const time = (iso: string) => iso.slice(11, 16);
const minutesAfter = (iso: string, n: number) => new Date(Date.parse(iso + ":00Z") + n * 60_000).toISOString().slice(11, 16);

export function MessageView({ id }: { id: string }) {
  const go = useNav();
  const s = useSales();
  const it = s.item(id);
  const { m, c } = it;
  const [sel, setSel] = useState<number | null>(null);
  const [drawer, setDrawer] = useState(false);
  const h = it.handled;
  const dupOf = h?.kind === "duplicate" ? h.of : undefined;
  const order = m.purpose === "status" ? s.orders.find((o) => o.customerId === c.id && o.ref === m.ref) : s.orders.find((o) => o.id === dupOf);

  return (
    <div className="page">
      <div>
        <button className="back" onClick={() => go({ name: "inbox" })}><ArrowLeft size={15} /> Inbox</button>
        <div className="file-head">
          <div>
            <h1>{PURPOSE[m.purpose]} · {c.name} <InboxBadge status={it.status} m={m} /></h1>
            <div className="file-meta">
              <span><LangPill lang={c.lang} /> {c.city}, {c.country} · {c.desk}</span>
              <span>Received <b>{time(m.receivedAt)}</b></span>
              {m.ref && <span>Their ref. <b>{m.ref}</b></span>}
              {m.requested && <span>Wanted by <b>{day(m.requested)}</b></span>}
              <Signal c={c} today={s.today} />
            </div>
          </div>
        </div>
      </div>

      <Outcome it={it} />

      <div className="msg-grid">
        <Original m={m} sel={sel} />
        <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
          {m.purpose === "status" && order && <StatusPanel it={it} order={order} />}
          {m.purpose !== "status" && it.draft && (
            <>
              <LinesPanel it={it} d={it.draft} sel={sel} onSel={setSel} onApprove={() => setDrawer(true)} />
              {!it.handled && it.status !== "autopilot" && <ChecksPanel it={it} d={it.draft} sel={sel} onSel={setSel} />}
              {m.purpose === "quote" && <QuotePanel it={it} d={it.draft} />}
              {(it.handled?.kind === "booked" || it.status === "autopilot") && (
                <section className="panel"><div className="panel-head"><h2>Confirmation sent</h2></div>
                  <div className="panel-body"><Confirmation it={it} d={it.draft} so={it.handled?.kind === "booked" ? it.handled.so : it.auto!.id} /></div></section>
              )}
            </>
          )}
          {it.handled?.kind === "duplicate" && order && (
            <section className="panel"><div className="panel-head"><h2>Reply sent</h2><span className="hint">The status of the order they already placed</span></div>
              <div className="panel-body"><StatusMail it={it} order={order} /></div></section>
          )}
        </div>
      </div>

      {drawer && it.draft && m.purpose === "order" && (
        <Drawer title="Confirm and book" onClose={() => setDrawer(false)}
          foot={<><span className="muted" style={{ marginRight: "auto", fontSize: 12.5 }}>Books in the ERP, then sends</span>
            <button className="btn" onClick={() => setDrawer(false)}>Cancel</button>
            <button className="btn money" onClick={() => { s.book(id); setDrawer(false); }}><Send size={15} /> Approve, book and send</button></>}>
          <Confirmation it={it} d={it.draft} so={s.nextSo} />
        </Drawer>
      )}
    </div>
  );
}

function Outcome({ it }: { it: Item }) {
  const h = it.handled;
  const box = (title: string, sub: ReactNode, icon?: ReactNode) => (
    <div className="result" role="status">{icon}<div><h2>{title}</h2><p>{sub}</p></div></div>
  );
  if (it.status === "autopilot")
    return box(`Booked on autopilot at ${minutesAfter(it.m.receivedAt, 2)} as ${it.auto!.id}`,
      `${it.c.short} is on the autopilot lane: every line matched our article numbers at 97%+, all in stock, every check passed, and the order is under the ${eur(it.c.autopilotMaxEur, 0)} limit. No one touched it.`,
      <Bot size={26} aria-hidden />);
  if (h?.kind === "booked") return box(`Booked as ${h.so} at ${h.at}`, `Written to the ERP and confirmed to ${it.c.contact} in ${LANG_NAME[it.c.lang]}.${h.split ? " Split delivery." : ""}`);
  if (h?.kind === "duplicate") return box(`Held as a duplicate of ${h.of}`, `Nothing was booked twice. ${it.c.contact} got the status of the order that already exists, in ${LANG_NAME[it.c.lang]}.`);
  if (h?.kind === "answered") return box(`Answered at ${h.at}`, `Reply sent in ${LANG_NAME[it.c.lang]}, straight from the order and container data. No one had to look anything up.`);
  if (h?.kind === "quoted") return box(`Quote ${h.number} sent at ${h.at}`, "Prices from the customer's terms, dates from stock and the containers at sea.");
  return null;
}

// ---------- The original message ----------
function highlight(body: string, src?: string) {
  if (!src || !body.includes(src)) return body;
  const [a, ...rest] = body.split(src);
  return <>{a}<mark className="src-hit">{src}</mark>{rest.join(src)}</>;
}

function Original({ m, sel }: { m: Message; sel: number | null }) {
  const { item } = useSales();
  const lang = item(m.id).c.lang;
  const [en, setEn] = useState(false);
  const src = sel !== null ? m.lines[sel]?.src : undefined;
  return (
    <section className="panel original">
      <div className="panel-head"><h2>Original</h2>
        <span className="hint" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><ChannelIcon m={m} size={14} /> {m.channel === "excel" ? "Email with Excel order" : m.channel === "photo" ? "Photo from the showroom" : "Email"}</span>
        {lang !== "EN" && (
          <div className="seg end" role="group" aria-label="Show message in">
            <button aria-pressed={!en} onClick={() => setEn(false)}>{LANG_NAME[lang]}</button>
            <button aria-pressed={en} onClick={() => setEn(true)}><Languages size={13} style={{ verticalAlign: -2 }} /> English</button>
          </div>
        )}
      </div>
      <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="mail">
          <div className="mail-row"><span>From</span><span>{m.from}</span></div>
          <div className="mail-row"><span>Subject</span><span>{m.subject}</span></div>
          <div className="mail-body" lang={en ? "en" : lang.toLowerCase()}>{en ? m.bodyEn : highlight(m.body, src)}</div>
        </div>
        {m.channel === "excel" && (
          <div className="sheet-wrap">
            <div className="att-name"><ChannelIcon m={m} size={14} /> {m.attachment!.name} <small>{m.attachment!.size}</small></div>
            <table className="sheet">
              <thead><tr><th /><th>A</th><th>B</th><th>C</th><th>D</th></tr></thead>
              <tbody>
                <tr className="hdr"><td>1</td><td>Art.-Nr. / EAN</td><td>Bezeichnung</td><td>Menge</td><td>Preis €</td></tr>
                {m.lines.map((l, i) => (
                  <tr key={i} className={sel === i ? "on" : ""}><td>{i + 2}</td><td>{l.code ?? ""}</td><td>{l.text}</td><td className="r">{l.qty}</td><td className="r">{l.price?.toFixed(2).replace(".", ",") ?? ""}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {m.channel === "photo" && (
          <div>
            <div className="att-name"><ChannelIcon m={m} size={14} /> {m.attachment!.name} <small>{m.attachment!.size}</small></div>
            <div className="photo" role="img" aria-label="Photo of a handwritten order list">
              <div className="photo-title">Nowak — zamówienie</div>
              {m.lines.map((l, i) => (
                <div key={i} className={`hw${sel === i ? " on" : ""}${l.readConf < 0.9 ? " unsure" : ""}`}>{l.text} <span>— {l.qty}</span></div>
              ))}
              <div className="hw-sign">P.Z. 3/12</div>
            </div>
          </div>
        )}
        {en && m.channel !== "email" && <p className="muted" style={{ fontSize: 12.5 }}>The attachment is shown as received. The matched articles on the right are in English.</p>}
      </div>
    </section>
  );
}

// ---------- Lines: draft order or quote ----------
function worst(checks: SalesCheck[], i: number) {
  const mine = checks.filter((c) => c.line === i).sort((a, b) => RANK[a.status] - RANK[b.status]);
  return mine[0]?.status ?? "pass";
}

function LinesPanel({ it, d, sel, onSel, onApprove }: { it: Item; d: Draft; sel: number | null; onSel: (i: number) => void; onApprove: () => void }) {
  const quote = it.m.purpose === "quote";
  const done = !!it.handled || it.status === "autopilot";
  const fails = d.checks.filter((c) => c.status === "fail").length;
  return (
    <section className="panel">
      <div className="panel-head"><h2>{quote ? "Drafted quote" : done ? "Order" : "Draft order"}</h2>
        <span className="hint">{quote ? `${it.c.short}'s terms: list − ${it.c.discountPct}%, volume price from ${num(config.sales.volumeBreak.units)} units` : "Read by AI, matched and checked by rules. Click a line to see it in the original."}</span></div>
      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="draft">
          <thead><tr><th style={{ width: 30 }} /><th>Article</th><th className="r">Qty</th><th className="r">Price</th><th>Delivery</th><th className="r">Total</th></tr></thead>
          <tbody>
            {d.lines.map((l) => (
              <tr key={l.i} className={`click rise${sel === l.i ? " on" : ""}`} style={{ animationDelay: `${l.i * 90}ms` }} onClick={() => onSel(l.i)}>
                <td><CheckIcon status={done ? "pass" : worst(d.checks, l.i)} size={17} /></td>
                <td>
                  <div><b className="num">{l.sku ?? "—"}</b> {l.product?.name}</div>
                  <div className="small said">
                    <span>“{l.raw.text}”</span>
                    <span className="src">{SOURCE[l.match.source]}</span><Conf v={l.conf} />
                  </div>
                  {l.substituteFor && <div className="small" style={{ color: "var(--money)" }}>Instead of {productBySku(l.substituteFor).name}</div>}
                </td>
                <td className="r num">{num(l.qty)}{l.product && <div className="small">{Number.isInteger(l.qty / l.product.perCtn) ? `${l.qty / l.product.perCtn} ctns` : `${(l.qty / l.product.perCtn).toFixed(1)} ctns`}</div>}</td>
                <td className="r num">{eur(l.price)}{l.volume && <div className="small">volume price</div>}{l.raw.price !== undefined && Math.abs(l.raw.price - l.price) > 0.004 && <div className="small"><s>{eur(l.raw.price)}</s></div>}</td>
                <td><When l={l} /></td>
                <td className="r num strong">{eur(l.qty * l.price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="approve-bar">
        <div><span className="k">{quote ? "Quote value" : "Order value"}</span><b className="num">{eur(d.total)}</b></div>
        <div><span className="k">Margin</span><b className="num">{d.margin === null ? "—" : `${(d.margin * 100).toFixed(1)}%`}</b></div>
        <div><span className="k">Delivery</span><b>{d.plan.length ? d.plan.map((p) => day(p.date)).join(" + ") : "Not complete yet"}</b></div>
        {!done && !quote && (
          <button className="btn money" disabled={fails > 0} onClick={onApprove} title={fails ? `Resolve ${fails} problem${fails > 1 ? "s" : ""} first` : ""}>
            <Send size={15} /> {fails ? `${fails} to resolve` : "Approve and confirm"}
          </button>
        )}
      </div>
    </section>
  );
}

function QuotePanel({ it, d }: { it: Item; d: Draft }) {
  const s = useSales();
  const qNo = it.handled?.kind === "quoted" ? it.handled.number : `Q-2026-${it.m.id.slice(2)}`;
  const valid = new Date(Date.parse(s.today) + config.sales.quoteValidDays * 86_400_000).toISOString().slice(0, 10);
  return (
    <section className="panel">
      <div className="panel-head"><h2>{it.handled ? "Quote sent" : "Quote email"}</h2><span className="hint">Valid {config.sales.quoteValidDays} days. Dates hold only while the stock and containers do.</span></div>
      <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <MailPreview lang="EN" make={() => quoteMail(it.c, qNo, d.lines.map((l) => ({ ...mailLine(l, l.delivery), volume: l.volume })), d.total, valid)} />
        {!it.handled && <div><button className="btn money" onClick={() => s.sendQuote(it.m.id, qNo)}><Send size={15} /> Approve and send quote</button></div>}
      </div>
    </section>
  );
}

const mailLine = (l: DraftLine, date: string | null, qty = l.qty): MailLine => ({
  qty, sku: l.sku!, name: l.product!.name, price: l.price, date, rounded: l.rounded,
  insteadOf: l.substituteFor ? productBySku(l.substituteFor).name : undefined,
});

// With a split delivery, a line that ships in parts is listed once per delivery date.
function splitLines(l: DraftLine, c: Item["c"]): MailLine[] {
  const byDate = new Map<string, number>();
  for (const seg of l.segs) { const d = deliveryOf(seg, c); byDate.set(d, (byDate.get(d) ?? 0) + seg.qty); }
  return [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([d, q], k) => ({ ...mailLine(l, d, q), rounded: l.rounded && k === 0 }));
}

function Confirmation({ it, d, so }: { it: Item; d: Draft; so: string }) {
  const split = it.handled?.kind === "booked" ? it.handled.split : d.plan.length > 1;
  const sent = it.handled?.kind === "booked" || it.status === "autopilot";
  return <MailPreview lang={it.c.lang} note={sent ? `Sent in ${LANG_NAME[it.c.lang]}. Switch to read it in English.` : undefined}
    make={(lang) => confirmationMail(it.c, lang, so, it.m.ref ?? "", d.lines.flatMap((l) => (split ? splitLines(l, it.c) : [mailLine(l, d.complete)])), d.total, split)} />;
}

// ---------- Checks with one-click fixes ----------
function ChecksPanel({ it, d, sel, onSel }: { it: Item; d: Draft; sel: number | null; onSel: (i: number) => void }) {
  const { apply } = useSales();
  const open = d.checks.filter((c) => c.status !== "pass");
  const passed = d.checks.filter((c) => c.status === "pass");
  const fails = d.checks.filter((c) => c.status === "fail").length;
  return (
    <section className="panel">
      <div className="panel-head"><h2>Checks and suggested fixes</h2>
        <span className="hint">{fails ? `${fails} to resolve before booking` : open.length ? "Nothing blocking. Read the warnings, then approve." : "Everything passed"}</span></div>
      <div className="checks" style={{ marginTop: 8 }}>
        {[...open, ...passed].map((c) => (
          <div key={c.id} className={`check${c.line !== undefined && sel === c.line ? " on" : ""}`}>
            <CheckIcon status={c.status} />
            <div>
              <button className="check-main" onClick={() => c.line !== undefined && onSel(c.line)}>
                <span className="check-title">{c.title}</span>
                <span className="check-detail">{c.detail}</span>
              </button>
              {(c.fixes.length > 0 || (c.eur > 0 && c.status !== "pass")) && (
                <div className="check-foot">
                  {c.eur > 0 && c.status !== "pass" && <span className="check-eur">{eur(c.eur)}</span>}
                  {c.fixes.map((f) => (
                    <button key={f.label} className={`btn sm${f.tone === "primary" ? " primary" : ""}`} onClick={() => { apply(it.m.id, f.action); if ("line" in f.action) onSel(f.action.line); }}>{f.label}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="why"><ShieldCheck size={14} aria-hidden /> AI reads the message. Rules you control check every line, and every fix is logged with your name.</div>
    </section>
  );
}

// ---------- "Where's my order?" ----------
function orderRows(it: Item, order: BookedOrder, alloc: ReturnType<typeof useSales>["alloc"]) {
  const a = alloc.get(order.id)!;
  return order.lines.map((l, k) => {
    const sea = a[k].segs.find((x) => x.batch.ship);
    return { l, a: a[k], date: lineDate(a[k], it.c), ship: sea?.batch.ship, stock: a[k].segs.every((x) => x.batch.id === "stock") };
  });
}

function StatusMail({ it, order }: { it: Item; order: BookedOrder }) {
  const { alloc } = useSales();
  const rows = orderRows(it, order, alloc);
  return <MailPreview lang={it.c.lang} note={it.handled ? `Sent in ${LANG_NAME[it.c.lang]}. Switch to read it in English.` : undefined} make={(lang) => statusMail(it.c, lang, order.id, order.ref,
    rows.map((r) => ({ qty: r.l.qty, sku: r.l.sku, name: productBySku(r.l.sku).name, date: r.date, box: r.ship?.containerNo, eta: r.ship?.eta })),
    rows.some((r) => r.stock) && rows.some((r) => !r.stock))} />;
}

function StatusPanel({ it, order }: { it: Item; order: BookedOrder }) {
  const { alloc, answer } = useSales();
  const { status } = useDesk();
  const rows = orderRows(it, order, alloc);
  return (
    <>
      <section className="panel">
        <div className="panel-head"><h2>Found: {order.id}</h2><span className="hint">Booked {day(order.bookedOn)} · their ref. {order.ref}</span></div>
        <div className="table-wrap" style={{ marginTop: 8 }}>
          <table>
            <thead><tr><th>Article</th><th className="r">Qty</th><th>Where it is</th><th>Delivery to {it.c.short}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.l.sku}>
                  <td><b className="num">{r.l.sku}</b> {productBySku(r.l.sku).name}</td>
                  <td className="r num">{num(r.l.qty)}</td>
                  <td>{r.stock ? "In stock at the DC" : r.ship ? <>On <b className="num">{r.ship.containerNo}</b>, ETA {config.port} {day(r.ship.eta)}<div className="small">{status.get(r.ship.id) === "needs-attention" ? "Inbound desk is resolving a document problem" : "Documents checked, clear"}</div></> : "Not covered"}</td>
                  <td className="num strong">{r.date ? day(r.date) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="why"><ShieldCheck size={14} aria-hidden /> Dates come from the reservation on stock and the container's live ETA in the inbound desk.</div>
      </section>
      <section className="panel">
        <div className="panel-head"><h2>{it.handled ? "Reply sent" : "Reply drafted"}</h2></div>
        <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <StatusMail it={it} order={order} />
          {!it.handled && <div><button className="btn money" onClick={() => answer(it.m.id)}><Send size={15} /> Approve and send reply</button></div>}
        </div>
      </section>
    </>
  );
}
