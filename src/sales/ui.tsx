import { useState } from "react";
import { Camera, FileSpreadsheet, Mail } from "lucide-react";
import type { Customer, DraftLine, Lang, Message } from "./types";
import type { InboxStatus } from "./store";
import type { Mail as MailT } from "./drafts";
import { LANG_NAME } from "./drafts";
import { rhythm } from "./engine";
import { day } from "../engine/format";

export const inboxMeta: Record<InboxStatus, { label: string; cls: string }> = {
  "needs-attention": { label: "Needs a person", cls: "b-fail" },
  ready: { label: "Ready to approve", cls: "b-money" },
  autopilot: { label: "Booked on autopilot", cls: "b-sea" },
  booked: { label: "Booked", cls: "b-neutral" },
  duplicate: { label: "Duplicate held", cls: "b-neutral" },
  answered: { label: "Answered", cls: "b-neutral" },
  quoted: { label: "Quote sent", cls: "b-neutral" },
};

export function InboxBadge({ status, m }: { status: InboxStatus; m: Message }) {
  const meta = status === "ready" && m.purpose !== "order" ? { label: m.purpose === "quote" ? "Quote drafted" : "Reply drafted", cls: "b-money" } : inboxMeta[status];
  return <span className={`badge ${meta.cls}`}>{meta.label}</span>;
}

export const PURPOSE: Record<Message["purpose"], string> = { order: "Order", status: "Where's my order?", quote: "Quote request" };

export const LangPill = ({ lang }: { lang: Lang }) => <span className="lang" title={LANG_NAME[lang]}>{lang}</span>;

export function ChannelIcon({ m, size = 15 }: { m: Message; size?: number }) {
  const Icon = m.channel === "excel" ? FileSpreadsheet : m.channel === "photo" ? Camera : Mail;
  const label = m.channel === "excel" ? "Excel attachment" : m.channel === "photo" ? "Photo from the showroom" : "Email";
  return <Icon size={size} className="muted" aria-label={label} />;
}

// Where a line's goods come from and when they reach the customer.
export function When({ l }: { l: DraftLine }) {
  if (!l.product) return <span className="when w-short">No article</span>;
  if (l.short) return <span className="when w-short">Sold out</span>;
  const sea = l.segs.filter((s) => s.batch.ship);
  const risky = sea.some((s) => s.batch.risks.length);
  const label = !sea.length ? "In stock" : sea.length === l.segs.length ? "At sea" : "Stock + sea";
  return (
    <span className={`when ${risky ? "w-risk" : sea.length ? "w-sea" : "w-stock"}`} title={sea.map((s) => `${s.qty} on ${s.batch.ship!.containerNo}, ETA ${day(s.batch.ship!.eta)}${s.batch.note ? ` (${s.batch.note})` : ""}`).join("\n") || undefined}>
      {label} · {day(l.delivery!)}
    </span>
  );
}

export const SOURCE: Record<DraftLine["match"]["source"], string> = {
  memory: "Customer memory", ean: "Barcode", article: "Article no.", search: "Product search", none: "No match",
};

export function Conf({ v }: { v: number }) {
  return <span className={`conf ${v < 0.9 ? "low" : ""}`} title={`${Math.round(v * 100)}% confidence`} style={{ width: 40, display: "inline-block", verticalAlign: "middle" }}><i style={{ width: `${v * 100}%` }} /></span>;
}

// A drafted email, readable in the customer's language or in English.
export function MailPreview({ lang, make, note }: { lang: Lang; make: (l: Lang) => MailT; note?: string }) {
  const [shown, setShown] = useState<Lang>(lang);
  const mail = make(shown);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {lang !== "EN" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div className="seg" role="group" aria-label="Email language">
            <button aria-pressed={shown === lang} onClick={() => setShown(lang)}>{LANG_NAME[lang]}</button>
            <button aria-pressed={shown === "EN"} onClick={() => setShown("EN")}>English</button>
          </div>
          <span className="muted" style={{ fontSize: 12.5 }}>{note ?? `Goes out in ${LANG_NAME[lang]}. Read it in English before you approve.`}</span>
        </div>
      )}
      <div className="mail">
        <div className="mail-row"><span>To</span><span>{mail.to}</span></div>
        <div className="mail-row"><span>Subject</span><span>{mail.subject}</span></div>
        <div className="mail-body" lang={shown.toLowerCase()}>{mail.body}</div>
      </div>
    </div>
  );
}

// Ordering rhythm: one dot per order over the last year, sized by value.
export function Rhythm({ c, today, width = 180 }: { c: Customer; today: string; width?: number }) {
  const span = 365, H = 22;
  const max = Math.max(...c.history.map((h) => h.eur));
  const x = (iso: string) => width - ((Date.parse(today) - Date.parse(iso)) / 86_400_000 / span) * width;
  const r = rhythm(c.history, today);
  const col = r.signal === "late" ? "#b3261e" : r.signal === "shrinking" ? "#975400" : "#1d6aa1";
  return (
    <svg width={width} height={H} role="img" aria-label={r.text} style={{ display: "block" }}>
      <line x1={0} x2={width} y1={H / 2} y2={H / 2} stroke="#e9edf1" />
      {c.history.filter((h) => x(h.date) >= 0).map((h) => <circle key={h.date} cx={x(h.date)} cy={H / 2} r={2 + 4 * (h.eur / max)} fill={col} opacity={0.75} />)}
      <line x1={width - 0.5} x2={width - 0.5} y1={2} y2={H - 2} stroke="#5f6e7b" strokeDasharray="2 2" />
    </svg>
  );
}

export function Signal({ c, today }: { c: Customer; today: string }) {
  const r = rhythm(c.history, today);
  if (!r.signal) return null;
  return <span className={`badge ${r.signal === "late" ? "b-fail" : "b-warn"}`} title={r.text}>{r.signal === "late" ? "Ordering late" : "Orders shrinking"}</span>;
}
