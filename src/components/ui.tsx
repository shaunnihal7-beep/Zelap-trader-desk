import { AlertTriangle, CheckCircle2, CircleDashed, CircleSlash, XCircle } from "lucide-react";
import type { CheckResult, CheckStatus, DocType, Shipment, ShipmentStatus } from "../types";

export const statusMeta: Record<ShipmentStatus, { label: string; cls: string }> = {
  "needs-attention": { label: "Needs attention", cls: "b-fail" },
  "docs-missing": { label: "Documents missing", cls: "b-warn" },
  "at-sea": { label: "At sea · clear", cls: "b-sea" },
  arriving: { label: "Arriving · clear", cls: "b-sea" },
  matched: { label: "Matched · ready to book", cls: "b-money" },
  booked: { label: "Booked in ERP", cls: "b-neutral" },
};

export function StatusBadge({ status }: { status: ShipmentStatus }) {
  const m = statusMeta[status];
  return <span className={`badge ${m.cls}`}>{m.label}</span>;
}

export function CheckIcon({ status, size = 18 }: { status: CheckStatus; size?: number }) {
  const p = { size, strokeWidth: 2.2, "aria-hidden": true };
  if (status === "fail") return <XCircle {...p} className="st-fail" />;
  if (status === "warn") return <AlertTriangle {...p} className="st-warn" />;
  if (status === "pass") return <CheckCircle2 {...p} className="st-pass" />;
  if (status === "accepted") return <CircleSlash {...p} className="st-accepted" />;
  return <CircleDashed {...p} className="st-pending" />;
}

const CHIPS: [DocType, string][] = [["INVOICE", "INV"], ["PACKING_LIST", "PL"], ["BL", "B/L"], ["CERTIFICATE", "CERT"], ["GOODS_RECEIPT", "GR"]];

export function DocChips({ s }: { s: Shipment }) {
  return (
    <span className="chips" aria-label="Documents received">
      {CHIPS.filter(([t]) => t !== "CERTIFICATE" || s.requiredCerts.length).map(([t, l]) => {
        const has = s.docs.some((d) => d.type === t);
        const certMissing = t === "CERTIFICATE" && s.requiredCerts.some((c) => !s.docs.some((d) => d.certType === c));
        const missing = (t !== "GOODS_RECEIPT" && !has) || certMissing;
        return <span key={t} className={`chip ${missing ? "missing" : has ? "on" : ""}`} title={missing ? `${l} missing` : has ? `${l} received` : `${l} not yet`}>{l}</span>;
      })}
    </span>
  );
}

export const openFails = (cs: CheckResult[]) => cs.filter((c) => c.status === "fail");
export const atStake = (cs: CheckResult[]) => openFails(cs).reduce((a, c) => a + c.eur, 0);
