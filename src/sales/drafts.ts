// Drafts customer emails in the customer's language (and in English for the person approving).
// Nothing is sent without approval.
import type { Customer, Lang } from "./types";
import { config } from "../config";

const LOCALE: Record<Lang, string> = { EN: "en-GB", DE: "de-DE", FR: "fr-FR", NL: "nl-NL", PL: "pl-PL" };
export const LANG_NAME: Record<Lang, string> = { EN: "English", DE: "German", FR: "French", NL: "Dutch", PL: "Polish" };

export const dateIn = (iso: string, lang: Lang) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString(LOCALE[lang], { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
const money = (n: number, lang: Lang) => new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: "EUR" }).format(n);
const count = (n: number, lang: Lang) => new Intl.NumberFormat(LOCALE[lang]).format(n);

interface Phrases {
  hi: (c: Customer) => string;
  confirmSubject: (so: string, ref: string) => string;
  confirmIntro: (ref: string, so: string) => string;
  delivery: string;
  rounded: string;
  instead: (old: string) => string;
  split: string;
  total: (v: string) => string;
  sign: string;
  delaySubject: (so: string) => string;
  delayIntro: (so: string, ref: string) => string;
  moved: (to: string, from: string) => string;
  stockAhead: string;
  sorry: string;
  statusSubject: (so: string) => string;
  statusIntro: (so: string, ref: string) => string;
  inStock: (d: string) => string;
  atSea: (box: string, eta: string, d: string) => string;
  notYet: string;
}

const team = (closing: string, dept: string) => `${closing}\n${dept}\n${config.clientName}`;

const P: Record<Lang, Phrases> = {
  EN: {
    hi: (c) => `Dear ${c.contact},`,
    confirmSubject: (so, ref) => `Order confirmation ${so} (your ref. ${ref})`,
    confirmIntro: (ref, so) => `Thank you for your order ${ref}. We have booked it as ${so}:`,
    delivery: "delivery", rounded: "(rounded up to full cartons)", instead: (o) => `(instead of ${o}, which is sold out)`,
    split: "We will deliver in two parts, so you get the items in stock straight away.",
    total: (v) => `Order total: ${v} excl. VAT`, sign: team("Kind regards,", "Inside sales"),
    delaySubject: (so) => `Your order ${so}: new delivery date`,
    delayIntro: (so, ref) => `The container carrying part of your order ${so} (your ref. ${ref}) has been delayed at sea. We are letting you know straight away so you can plan.`,
    moved: (to, from) => `now ${to} (was ${from})`,
    stockAhead: "Everything else on this order is in stock. If you like, we can send it ahead now.",
    sorry: "We are sorry for the inconvenience. If you would like to change anything, just reply to this email.",
    statusSubject: (so) => `Your order ${so}: where it stands`,
    statusIntro: (so, ref) => `Thank you for your message. This is where your order ${so} (your ref. ${ref}) stands:`,
    inStock: (d) => `in stock, delivery ${d}`,
    atSea: (box, eta, d) => `at sea on container ${box}, due in ${config.port} ${eta}; delivery to you ${d}`,
    notYet: "not in stock; we will confirm a date shortly",
  },
  DE: {
    hi: (c) => `Guten Tag ${c.contact},`,
    confirmSubject: (so, ref) => `Auftragsbestätigung ${so} (Ihre Bestellung ${ref})`,
    confirmIntro: (ref, so) => `vielen Dank für Ihre Bestellung ${ref}. Wir haben sie unter der Auftragsnummer ${so} gebucht:`,
    delivery: "Lieferung", rounded: "(auf volle Kartons aufgerundet)", instead: (o) => `(statt ${o}, ausverkauft)`,
    split: "Wir liefern in zwei Teilen, damit Sie die vorrätige Ware sofort erhalten.",
    total: (v) => `Auftragswert: ${v} zzgl. MwSt.`, sign: team("Mit freundlichen Grüßen", "Vertriebsinnendienst"),
    delaySubject: (so) => `Ihr Auftrag ${so}: neuer Liefertermin`,
    delayIntro: (so, ref) => `der Container mit einem Teil Ihres Auftrags ${so} (Ihre Bestellung ${ref}) hat sich auf See verspätet. Wir informieren Sie sofort, damit Sie planen können.`,
    moved: (to, from) => `jetzt ${to} (bisher ${from})`,
    stockAhead: "Die übrigen Artikel dieses Auftrags sind vorrätig. Auf Wunsch liefern wir sie vorab.",
    sorry: "Wir bitten um Ihr Verständnis. Wenn Sie etwas ändern möchten, antworten Sie einfach auf diese E-Mail.",
    statusSubject: (so) => `Ihr Auftrag ${so}: aktueller Stand`,
    statusIntro: (so, ref) => `danke für Ihre Nachricht. So ist der Stand Ihres Auftrags ${so} (Ihre Bestellung ${ref}):`,
    inStock: (d) => `vorrätig, Lieferung ${d}`,
    atSea: (box, eta, d) => `auf See im Container ${box}, Ankunft ${config.port} ${eta}; Lieferung an Sie ${d}`,
    notYet: "nicht vorrätig; wir nennen Ihnen den Termin in Kürze",
  },
  FR: {
    hi: (c) => `Bonjour ${c.contact},`,
    confirmSubject: (so, ref) => `Confirmation de commande ${so} (votre réf. ${ref})`,
    confirmIntro: (ref, so) => `Merci pour votre commande ${ref}. Nous l’avons enregistrée sous le numéro ${so} :`,
    delivery: "livraison le", rounded: "(arrondi au carton complet)", instead: (o) => `(à la place de ${o}, en rupture de stock)`,
    split: "Nous livrerons en deux fois afin que vous receviez tout de suite les articles en stock.",
    total: (v) => `Montant de la commande : ${v} HT`, sign: team("Bien cordialement,", "Service commercial"),
    delaySubject: (so) => `Votre commande ${so} : nouvelle date de livraison`,
    delayIntro: (so, ref) => `Le conteneur qui transporte une partie de votre commande ${so} (votre réf. ${ref}) a pris du retard en mer. Nous vous prévenons dès maintenant pour que vous puissiez vous organiser.`,
    moved: (to, from) => `désormais le ${to} (au lieu du ${from})`,
    stockAhead: "Les autres articles de la commande sont en stock. Si vous le souhaitez, nous pouvons vous les livrer dès maintenant.",
    sorry: "Nous vous prions de nous excuser pour ce contretemps. Pour toute modification, il vous suffit de répondre à ce message.",
    statusSubject: (so) => `Votre commande ${so} : point sur la livraison`,
    statusIntro: (so, ref) => `Merci pour votre message. Voici où en est votre commande ${so} (votre réf. ${ref}) :`,
    inStock: (d) => `en stock, livraison le ${d}`,
    atSea: (box, eta, d) => `en mer dans le conteneur ${box}, arrivée à ${config.port} le ${eta} ; livraison chez vous le ${d}`,
    notYet: "en rupture ; nous vous communiquerons une date rapidement",
  },
  NL: {
    hi: (c) => `Beste ${c.contact},`,
    confirmSubject: (so, ref) => `Orderbevestiging ${so} (uw ref. ${ref})`,
    confirmIntro: (ref, so) => `Bedankt voor uw bestelling ${ref}. We hebben deze geboekt onder ordernummer ${so}:`,
    delivery: "levering", rounded: "(afgerond op volle dozen)", instead: (o) => `(in plaats van ${o}, uitverkocht)`,
    split: "We leveren in twee delen, zodat u de artikelen die op voorraad zijn meteen ontvangt.",
    total: (v) => `Orderwaarde: ${v} excl. btw`, sign: team("Met vriendelijke groet,", "Binnendienst verkoop"),
    delaySubject: (so) => `Uw order ${so}: nieuwe leverdatum`,
    delayIntro: (so, ref) => `De container met een deel van uw order ${so} (uw ref. ${ref}) heeft vertraging opgelopen op zee. We laten het u meteen weten, zodat u kunt plannen.`,
    moved: (to, from) => `nu ${to} (was ${from})`,
    stockAhead: "De overige artikelen van deze order zijn op voorraad. Als u wilt, sturen we die alvast vooruit.",
    sorry: "Excuses voor het ongemak. Wilt u iets wijzigen? Beantwoord dan deze e-mail.",
    statusSubject: (so) => `Uw order ${so}: stand van zaken`,
    statusIntro: (so, ref) => `Bedankt voor uw bericht. Zo staat uw order ${so} (uw ref. ${ref}) ervoor:`,
    inStock: (d) => `op voorraad, levering ${d}`,
    atSea: (box, eta, d) => `onderweg over zee in container ${box}, aankomst ${config.port} ${eta}; levering bij u ${d}`,
    notYet: "niet op voorraad; we laten u de datum snel weten",
  },
  PL: {
    hi: () => "Dzień dobry,",
    confirmSubject: (so, ref) => `Potwierdzenie zamówienia ${so} (Państwa nr ${ref})`,
    confirmIntro: (ref, so) => `Dziękujemy za zamówienie ${ref}. Przyjęliśmy je pod numerem ${so}:`,
    delivery: "dostawa", rounded: "(zaokrąglono do pełnych kartonów)", instead: (o) => `(zamiast: ${o} – produkt wyprzedany)`,
    split: "Wyślemy towar w dwóch częściach, aby produkty dostępne w magazynie dotarły do Państwa od razu.",
    total: (v) => `Wartość zamówienia: ${v} netto`, sign: team("Z poważaniem", "Dział sprzedaży"),
    delaySubject: (so) => `Zamówienie ${so}: nowy termin dostawy`,
    delayIntro: (so, ref) => `Kontener z częścią Państwa zamówienia ${so} (Państwa nr ${ref}) jest opóźniony na morzu. Informujemy o tym od razu, aby mogli Państwo odpowiednio zaplanować dostawy.`,
    moved: (to, from) => `teraz ${to} (wcześniej ${from})`,
    stockAhead: "Pozostałe produkty z zamówienia są dostępne w magazynie. Na życzenie możemy wysłać je wcześniej.",
    sorry: "Przepraszamy za utrudnienia. Jeśli chcą Państwo coś zmienić, prosimy o odpowiedź na tę wiadomość.",
    statusSubject: (so) => `Zamówienie ${so}: status`,
    statusIntro: (so, ref) => `Dziękujemy za wiadomość. Oto aktualny status zamówienia ${so} (Państwa nr ${ref}):`,
    inStock: (d) => `dostępne w magazynie, dostawa ${d}`,
    atSea: (box, eta, d) => `w drodze, kontener ${box}, planowany przyjazd do portu ${config.port}: ${eta}; dostawa do Państwa: ${d}`,
    notYet: "brak w magazynie; wkrótce podamy termin",
  },
};

export interface Mail { to: string; subject: string; body: string }
export interface MailLine { qty: number; sku: string; name: string; price?: number; date: string | null; rounded?: boolean; insteadOf?: string; box?: string; eta?: string }

const item = (l: MailLine, lang: Lang) => `${count(l.qty, lang)} × ${l.sku} ${l.name}`;

export function confirmationMail(c: Customer, lang: Lang, so: string, ref: string, lines: MailLine[], total: number, split: boolean): Mail {
  const p = P[lang];
  const rows = lines.map((l) => `• ${item(l, lang)} · ${money(l.price!, lang)} · ${p.delivery} ${l.date ? dateIn(l.date, lang) : "—"}${l.rounded ? ` ${p.rounded}` : ""}${l.insteadOf ? ` ${p.instead(l.insteadOf)}` : ""}`);
  return { to: c.email, subject: p.confirmSubject(so, ref),
    body: [p.hi(c), "", p.confirmIntro(ref, so), "", ...rows, "", ...(split ? [p.split, ""] : []), p.total(money(total, lang)), "", p.sign].join("\n") };
}

export function delayMail(c: Customer, lang: Lang, so: string, ref: string, moved: MailLine[], wasDates: (string | null)[], stockAhead: boolean): Mail {
  const p = P[lang];
  const rows = moved.map((l, k) => `• ${item(l, lang)}: ${l.date ? p.moved(dateIn(l.date, lang), wasDates[k] ? dateIn(wasDates[k]!, lang) : "—") : p.notYet}`);
  return { to: c.email, subject: p.delaySubject(so),
    body: [p.hi(c), "", p.delayIntro(so, ref), "", ...rows, "", ...(stockAhead ? [p.stockAhead, ""] : []), p.sorry, "", p.sign].join("\n") };
}

export function statusMail(c: Customer, lang: Lang, so: string, ref: string, lines: MailLine[], stockAhead: boolean): Mail {
  const p = P[lang];
  const rows = lines.map((l) => `• ${item(l, lang)}: ${!l.date ? p.notYet : l.box ? p.atSea(l.box, dateIn(l.eta!, lang), dateIn(l.date, lang)) : p.inStock(dateIn(l.date, lang))}`);
  return { to: c.email, subject: p.statusSubject(so),
    body: [p.hi(c), "", p.statusIntro(so, ref), "", ...rows, "", ...(stockAhead ? [p.stockAhead, ""] : []), p.sign].join("\n") };
}

// shortcut: quotes are drafted in English only (every quote request in the demo is English); add phrases per language when needed.
export function quoteMail(c: Customer, number: string, lines: (MailLine & { volume: boolean })[], total: number, validUntil: string): Mail {
  const vb = config.sales.volumeBreak;
  const rows = lines.map((l) => `• ${item(l, "EN")} · ${money(l.price!, "EN")} per unit${l.volume ? ` (incl. ${vb.pct}% volume price)` : ""} · ${money(l.qty * l.price!, "EN")} · delivery from ${l.date ? dateIn(l.date, "EN") : "to be confirmed"}`);
  const notes = [
    ...(lines.some((l) => l.rounded) ? ["Quantities are rounded up to full cartons."] : []),
    ...(lines.some((l) => l.volume) ? [`Volume price: ${vb.pct}% off from ${count(vb.units, "EN")} units of one item.`] : []),
  ];
  return { to: c.email, subject: `Quotation ${number} for ${c.name}`,
    body: [P.EN.hi(c), "", `Thank you for your enquiry. Here is our quotation, valid until ${dateIn(validUntil, "EN")}:`, "", ...rows, "",
      `Total: ${money(total, "EN")} excl. VAT, delivered to ${c.city}.`, ...notes, "",
      "Reply to this email to confirm and we will book the order the same day.", "", P.EN.sign].join("\n") };
}
