// The delay cascade: one message per affected customer, in their language, approved in one go.
import { useState } from "react";
import { ChevronDown, ChevronRight, Send } from "lucide-react";
import { Drawer } from "../../components/Drawers";
import { useDesk } from "../../store";
import { useSales } from "../store";
import { day, eur0 } from "../../engine/format";
import { delayMail, LANG_NAME } from "../drafts";
import { productBySku } from "../data";
import { LangPill, MailPreview } from "../ui";

export function DelayDrawer({ shipId, onClose }: { shipId: string; onClose: () => void }) {
  const { delays, shipments } = useDesk();
  const { impacts, sendDelays } = useSales();
  const hit = impacts.filter((i) => i.moved.some((l) => l.ships.some((x) => x.id === shipId)));
  const [open, setOpen] = useState<string | null>(hit[0]?.order.id ?? null);
  const box = shipments.find((s) => s.id === shipId)!;
  const langs = [...new Set(hit.map((h) => h.customer.lang))];

  return (
    <Drawer title={`Delay on ${box.containerNo}: ${hit.length} customers`} onClose={onClose}
      foot={<><span className="muted" style={{ marginRight: "auto", fontSize: 12.5 }}>{langs.map((l) => LANG_NAME[l]).join(", ")}</span>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={() => { sendDelays(shipId, hit.length, langs.length); onClose(); }}><Send size={15} /> Approve and send {hit.length}</button></>}>
      <p style={{ fontSize: 13.5 }}>ETA {day(delays[shipId].from)} → <b>{day(delays[shipId].to)}</b>. These orders have goods reserved on this container. Each customer gets their new date in their own language, before they have to ask.</p>
      <div className="impacts">
        {hit.map((h) => {
          const on = open === h.order.id;
          const value = h.moved.reduce((a, l) => a + l.qty * l.price, 0);
          return (
            <div key={h.order.id} className={`impact-row${on ? " on" : ""}`}>
              <button className="impact-head" aria-expanded={on} onClick={() => setOpen(on ? null : h.order.id)}>
                {on ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
                <LangPill lang={h.customer.lang} />
                <span style={{ minWidth: 0 }}><b>{h.customer.name}</b><span className="small muted" style={{ display: "block" }}>{h.order.id} · {h.moved.map((l) => `${productBySku(l.sku).name.split(",")[0]}: ${l.from ? day(l.from) : "—"} → ${l.to ? day(l.to) : "—"}`).join(" · ")}</span></span>
                <span className="num strong" style={{ marginLeft: "auto" }}>{eur0(value)}</span>
              </button>
              {on && (
                <div style={{ padding: "4px 4px 12px" }}>
                  <MailPreview lang={h.customer.lang} make={(lang) => delayMail(h.customer, lang, h.order.id, h.order.ref,
                    h.moved.map((l) => ({ qty: l.qty, sku: l.sku, name: productBySku(l.sku).name, date: l.to })), h.moved.map((l) => l.from), h.stockAhead)} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Drawer>
  );
}
