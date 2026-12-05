import { useState } from "react";
import { Topbar, useNav } from "../../App";
import { useSales, type Item } from "../store";
import { eur0 } from "../../engine/format";
import { ChannelIcon, InboxBadge, LangPill, PURPOSE } from "../ui";

const TABS: { key: string; label: string; test: (i: Item) => boolean }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "person", label: "Needs a person", test: (i) => i.status === "needs-attention" },
  { key: "ready", label: "Ready to approve", test: (i) => i.status === "ready" },
  { key: "done", label: "Done", test: (i) => !["needs-attention", "ready"].includes(i.status) },
];

export function Inbox() {
  const go = useNav();
  const { items } = useSales();
  const [tab, setTab] = useState("all");
  const rows = items.filter(TABS.find((t) => t.key === tab)!.test);
  return (
    <>
      <Topbar title="Sales inbox" sub="Every customer email, file and showroom photo, read and drafted before anyone opens it" />
      <div className="page">
        <section className="panel">
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}>
                {t.label} <span className="n">{items.filter(t.test).length}</span>
              </button>
            ))}
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Received</th><th>Customer</th><th>Message</th><th className="r">Lines</th><th className="r">Value</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((i) => {
                  const fails = i.draft?.checks.filter((c) => c.status === "fail").length ?? 0;
                  return (
                    <tr key={i.m.id} className="click" onClick={() => go({ name: "message", id: i.m.id })}>
                      <td className="num">{i.m.receivedAt.slice(11, 16)}</td>
                      <td><div className="strong"><LangPill lang={i.c.lang} /> {i.c.name}</div><div className="small">{i.m.from.split(" <")[0]} · {i.c.desk}</div></td>
                      <td><div style={{ display: "flex", alignItems: "center", gap: 7 }}><ChannelIcon m={i.m} /> <span className="purpose">{PURPOSE[i.m.purpose]}</span></div>
                        <div className="small">{i.m.subject}</div></td>
                      <td className="r num">{i.m.lines.length || "—"}</td>
                      <td className="r num strong">{i.draft ? eur0(i.draft.total) : "—"}</td>
                      <td><InboxBadge status={i.status} m={i.m} />{fails > 0 && <div className="small" style={{ marginTop: 3 }}>{fails} to resolve</div>}</td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={6} className="muted" style={{ padding: 28, textAlign: "center" }}>Nothing here right now.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
