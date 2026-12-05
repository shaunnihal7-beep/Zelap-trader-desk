// Drafts chase emails and claim lines from the open checks. A person approves before anything is sent.
import type { CheckResult, Shipment } from "../types";
import { config } from "../config";
import { supplierById } from "../data/suppliers";
import { docOf } from "./checks";
import { day, eur, num } from "./format";

const ZH_DOC: Record<string, string> = {
  "Commercial invoice": "商业发票", "Packing list": "装箱单", "Bill of lading": "提单",
  "Food contact (EU 1935/2004)": "食品接触材料符合性声明 (EU 1935/2004)", "EN 71 toy safety": "EN 71 玩具安全检测报告",
  "CE / RoHS conformity": "CE / RoHS 符合性声明",
};

function issueLine(s: Shipment, c: CheckResult, zh: boolean): string | null {
  const inv = docOf(s, "INVOICE"), po = docOf(s, "PO")!, pl = docOf(s, "PACKING_LIST"), bl = docOf(s, "BL"), gr = docOf(s, "GOODS_RECEIPT");
  const sku = c.id.split(":")[1];
  const il = inv?.lines.find((l) => l.sku === sku), pol = po.lines.find((l) => l.sku === sku);
  const item = il ? `${il.supplierCode} ${il.description}` : "";
  switch (c.kind) {
    case "price":
      return zh ? `${item}：发票单价 ${eur(il!.unitPrice!)}，与我方订单约定价格 ${eur(pol!.unitPrice!)} 不符。`
        : `${item}: invoice unit price ${eur(il!.unitPrice!)}, agreed price on our PO ${eur(pol!.unitPrice!)}.`;
    case "quantity": {
      const other = (gr ?? pl)?.lines.find((l) => l.sku === sku);
      if (!il || !other) return null;
      return zh ? `${item}：发票数量 ${num(il.qty)}，${gr ? "仓库实收" : "装箱单"} ${num(other.qty)}，相差 ${num(Math.abs(il.qty - other.qty))} 件。`
        : `${item}: ${num(il.qty)} invoiced, ${num(other.qty)} ${gr ? "received at our warehouse" : "on the packing list"} (${num(Math.abs(il.qty - other.qty))} units difference).`;
    }
    case "identity":
      return zh ? `提单上的集装箱号 ${bl?.containerNo} 与发票/装箱单上的 ${inv?.containerNo} 不一致。`
        : `The container number on the bill of lading (${bl?.containerNo}) differs from the invoice and packing list (${inv?.containerNo}).`;
    case "weight":
      return zh ? `装箱单毛重 ${num(pl!.grossKg!)} kg 与提单毛重 ${num(bl!.grossKg!)} kg 相差超过 5%。`
        : `Gross weight is ${num(pl!.grossKg!)} kg on the packing list and ${num(bl!.grossKg!)} kg on the bill of lading.`;
    case "documents": {
      const list = c.title.replace("Missing: ", "").split(", ");
      return zh ? `缺少文件：${list.map((d) => ZH_DOC[d] ?? d).join("、")}。` : `Missing document${list.length > 1 ? "s" : ""}: ${list.join(", ")}.`;
    }
    case "duplicate":
      return zh ? `发票 ${inv?.number} 与已收到的另一张发票明细和金额完全相同，请确认是否重复开票。`
        : `Invoice ${inv?.number} has the same lines and total as an invoice we already received. Please confirm whether it was sent twice.`;
    case "totals":
      return zh ? `发票 ${inv?.number} 的明细合计与发票总额不符。` : `The line totals on invoice ${inv?.number} do not add up to the invoice total.`;
    default:
      return null;
  }
}

export function chaseDraft(s: Shipment, checks: CheckResult[], zh: boolean) {
  const sup = supplierById(s.supplierId);
  const items = checks.filter((c) => c.status === "fail").map((c) => issueLine(s, c, zh)).filter(Boolean) as string[];
  const link = `https://upload.${config.vendor.toLowerCase()}.io/s/${s.poNumber.replace("-", "")}-${s.containerNo.slice(-4).toLowerCase()}`;
  const deadline = day(new Date(Date.parse(config.today) + 3 * 86_400_000).toISOString().slice(0, 10));
  const list = items.map((t, i) => `${i + 1}. ${t}`).join("\n");
  const subject = zh ? `采购订单 ${s.poNumber} / ${s.containerNo}：单据需更正` : `PO ${s.poNumber} / ${s.containerNo}: documents need correcting`;
  const body = zh
    ? `${sup.name} 您好，\n\n关于采购订单 ${s.poNumber}（集装箱 ${s.containerNo}，船名 ${s.vessel}，预计 ${day(s.eta)} 到港），我们在贵司单据中发现以下问题：\n\n${list}\n\n请于 ${deadline} 前通过下方安全链接上传更正后的文件，无需注册账号。\n\n此致\n采购部\n${config.clientName}`
    : `Dear ${sup.short} team,\n\nFor PO ${s.poNumber} (container ${s.containerNo}, vessel ${s.vessel}, ETA ${config.port} ${day(s.eta)}) we found the following on your documents:\n\n${list}\n\nPlease upload the corrected documents through the secure link below by ${deadline}. No account is needed.\n\nKind regards,\nPurchasing administration\n${config.clientName}`;
  return { to: sup.email, subject, body, link, count: items.length };
}

export function claimLines(s: Shipment, checks: CheckResult[]) {
  const inv = docOf(s, "INVOICE");
  return checks
    .filter((c) => c.status === "fail" && (c.kind === "price" || c.kind === "quantity") && c.eur > 0)
    .map((c) => {
      const il = inv?.lines.find((l) => l.sku === c.id.split(":")[1]);
      return { id: c.id, item: il ? `${il.supplierCode} ${il.description}` : c.title, issue: c.kind === "price" ? "Price above PO" : "Quantity short", eur: c.eur };
    });
}
