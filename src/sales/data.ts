// Synthetic sales data for the demo: products, customers, open orders and this morning's inbox.
// Items that also appear in the inbound desk take their cost and incoming containers from it.
import type { BookedOrder, Customer, Message, Product } from "./types";
import { netPrice } from "./engine";

export const eanOf = (sku: string) => {
  const base = `8712345${sku.replace("-", "").slice(2)}`;
  const sum = [...base].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0);
  return base + ((10 - (sum % 10)) % 10);
};

const P = (sku: string, name: string, group: string, perCtn: number, onHand: number, listPrice: number, keywords: string, extra: Partial<Product> = {}): Product =>
  ({ sku, name, group, perCtn, onHand, listPrice, keywords, ean: eanOf(sku), ...extra });

export const products: Product[] = [
  P("482-1173", "Stainless steel mixing bowl set, 3 pcs", "Cooking", 25, 420, 4.4, "mixing bowl set stainless steel rührschüssel edelstahl saladiers inox mengkommen rvs miski stal nierdzewna"),
  P("482-1190", "Silicone baking mat 40 × 30 cm", "Cooking", 50, 800, 2.09, "silicone baking mat backmatte silikon tapis cuisson bakmat siliconen mata silikonowa pieczenia"),
  P("482-1204", "Glass storage jar 1 L, bamboo lid", "Cooking", 12, 400, 3.95, "glass storage jar jars bamboo lid vorratsglas bambusdeckel bocal verre bambou voorraadpot glas bamboe słoik szklany pokrywka"),
  P("482-1215", "Bamboo cutting board set, 3 pcs", "Cooking", 16, 1500, 3.99, "bamboo cutting board boards sets schneidebrett bambus planche découper bambou snijplank bamboe deska bambusowa"),
  P("482-1222", "Enamel jug 1.5 L, cream", "Cooking", 12, 0, 5.95, "enamel jug cream emaille kanne creme cremefarben pichet émail crème kan dzbanek emaliowany kremowy",
    { buyPrice: 2.6, substitutes: ["482-1223"] }),
  P("482-1223", "Enamel jug 1.5 L, sage green", "Cooking", 12, 640, 5.95, "enamel jug sage green emaille kanne salbei salbeigrün pichet émail vert sauge kan saliegroen dzbanek emaliowany szałwiowy",
    { buyPrice: 2.6, substitutes: ["482-1222"] }),
  P("530-2210", "LED string lights 200, warm white, outdoor", "Electronics", 24, 1200, 7.95, "led string lights warm white outdoor lichterkette warmweiß außen guirlande lumineuse lichtsnoer łańcuch świetlny"),
  P("530-2234", "LED curtain light 3 × 3 m, timer", "Electronics", 12, 300, 13.5, "led curtain light lights timer lichtervorhang rideau lumineux lichtgordijn kurtyna świetlna"),
  P("615-4402", "Glass baubles 8 cm, set of 12, champagne", "Christmas", 24, 600, 4.49, "glass baubles christmas champagne weihnachtskugeln glas boules noël verre kerstballen bombki szklane szampan",
    { season: "christmas" }),
  P("615-4417", "Felt star garland 1.5 m", "Christmas", 100, 2500, 1.69, "felt star garland filzstern girlande guirlandes étoiles feutre slinger vilten sterren girlanda gwiazdki filcowe",
    { season: "christmas" }),
  P("710-3305", "Plant pot 30 cm, recycled plastic, anthracite", "Garden", 30, 5000, 3.19, "plant pot anthracite blumentopf anthrazit pot fleurs bloempot antraciet doniczka antracyt"),
  P("710-3318", "Garden hose 15 m with spray nozzle", "Garden", 8, 900, 9.69, "garden hose spray nozzle gartenschlauch tuyau arrosage tuinslang wąż ogrodowy"),
  P("710-3340", "Solar garden light, set of 10", "Garden", 12, 2000, 7.15, "solar garden light set solarleuchte gartenleuchte lampe solaire jardin tuinlamp lampki solarne ogrodowe"),
  P("710-3352", "Garden gloves, 3 pairs", "Garden", 120, 3000, 2.12, "garden gloves pairs gartenhandschuhe gants jardin tuinhandschoenen rękawice ogrodowe pary"),
  P("710-3355", "Garden gloves, leather, 1 pair", "Garden", 60, 1200, 3.25, "leather garden gloves work lederhandschuhe gants cuir werkhandschoenen leer rękawice skórzane ogrodowe",
    { buyPrice: 1.4 }),
  P("820-1150", "Screwdriver bit set, 32 pcs", "Tools", 40, 3000, 5.45, "screwdriver bit set bits schraubendreher embouts tournevis bitset schroevendraaier bity wkrętakowe"),
  P("820-1188", "Tape measure 5 m, magnetic hook", "Tools", 60, 4000, 2.25, "tape measure maßband mètre ruban rolmaat miarka zwijana"),
];

export const productBySku = (sku: string) => products.find((p) => p.sku === sku)!;

// Order history ending on `last`, every `gap` days; `shrink` scales the three most recent orders.
function hist(last: string, gap: number, n: number, eur: number, shrink = 1) {
  const jitter = [0, 3, -2, 1, -1, 2];
  return Array.from({ length: n }, (_, k) => {
    const i = n - 1 - k; // 0 = most recent
    const date = new Date(Date.parse(last) - (i * gap + (i ? jitter[i % 6] : 0)) * 86_400_000).toISOString().slice(0, 10);
    return { date, eur: Math.round(eur * (1 + 0.08 * ((i * 5) % 3 - 1)) * (i < 3 ? shrink : 1)) };
  });
}

const A = (sku: string, on: string, by: string) => ({ sku, on, by });

export const customers: Customer[] = [
  { id: "C1", name: "Haus & Garten Müller GmbH", short: "Müller", city: "Köln", country: "Germany", lang: "DE", contact: "Anja Weber",
    email: "einkauf@hausgarten-mueller.example", desk: "German desk", discountPct: 25, creditLimit: 60000, openBalance: 18400, overdueDays: 0,
    transitDays: 2, autopilot: false, autopilotMaxEur: 0, history: hist("2026-12-01", 28, 12, 9800),
    aliases: { "HG-44810": A("482-1173", "2026-10-14", "Jonas Hofmann"), "HG-52210": A("530-2210", "2026-10-14", "Jonas Hofmann"), "HG-44861": A("482-1215", "2026-11-02", "Jonas Hofmann") } },
  { id: "C2", name: "Kaufhaus Brandt KG", short: "Brandt", city: "Hamburg", country: "Germany", lang: "DE", contact: "Tobias Brandt",
    email: "t.brandt@kaufhaus-brandt.example", desk: "German desk", discountPct: 22, creditLimit: 40000, openBalance: 8200, overdueDays: 0,
    transitDays: 2, autopilot: true, autopilotMaxEur: 5000, history: hist("2026-11-14", 14, 12, 3100), aliases: {} },
  { id: "C3", name: "Bazar Lefèvre SARL", short: "Lefèvre", city: "Lyon", country: "France", lang: "FR", contact: "Julien Lefèvre",
    email: "achats@bazar-lefevre.example", desk: "French desk", discountPct: 20, creditLimit: 25000, openBalance: 21400, overdueDays: 41,
    transitDays: 3, autopilot: false, autopilotMaxEur: 0, history: hist("2026-11-19", 21, 12, 4600), aliases: {} },
  { id: "C4", name: "Delvaux Déco SRL", short: "Delvaux", city: "Liège", country: "Belgium", lang: "FR", contact: "Marc Delvaux",
    email: "commandes@delvaux-deco.example", desk: "Benelux desk", discountPct: 20, creditLimit: 30000, openBalance: 6100, overdueDays: 0,
    transitDays: 1, autopilot: false, autopilotMaxEur: 0, history: hist("2026-12-02", 30, 10, 2900),
    aliases: { "tapis de cuisson silicone 40 x 30": A("482-1190", "2026-09-30", "Claire Martin") } },
  { id: "C5", name: "Tuincentrum De Vries B.V.", short: "De Vries", city: "Utrecht", country: "Netherlands", lang: "NL", contact: "Els de Vries",
    email: "inkoop@tuincentrum-devries.example", desk: "Benelux desk", discountPct: 18, creditLimit: 35000, openBalance: 9700, overdueDays: 0,
    transitDays: 1, autopilot: false, autopilotMaxEur: 0, history: hist("2026-11-22", 30, 11, 5200),
    aliases: { "bakmat 40x30": A("482-1190", "2026-08-21", "Daan Smit") } },
  { id: "C6", name: "Dom i Ogród Nowak sp. z o.o.", short: "Nowak", city: "Poznań", country: "Poland", lang: "PL", contact: "Agnieszka Nowak",
    email: "zamowienia@dom-ogrod-nowak.example", desk: "Poland, field sales", discountPct: 24, creditLimit: 30000, openBalance: 7400, overdueDays: 0,
    transitDays: 3, autopilot: false, autopilotMaxEur: 0, history: hist("2026-11-25", 35, 10, 6800),
    aliases: { "lampki solarne 10 szt": A("710-3340", "2026-10-07", "Marta Kowalczyk") } },
  { id: "C7", name: "Harper & Lane Home Ltd", short: "Harper & Lane", city: "Leeds", country: "United Kingdom", lang: "EN", contact: "Tom Harper",
    email: "tom.harper@harperlane.example", desk: "UK desk", discountPct: 20, creditLimit: 50000, openBalance: 12800, overdueDays: 0,
    transitDays: 4, autopilot: false, autopilotMaxEur: 0, history: hist("2026-11-27", 45, 8, 14000, 0.62), aliases: {} },
  { id: "C8", name: "Wohnwelt Gruber GmbH", short: "Gruber", city: "Graz", country: "Austria", lang: "DE", contact: "Stefan Gruber",
    email: "einkauf@wohnwelt-gruber.example", desk: "German desk", discountPct: 22, creditLimit: 30000, openBalance: 0, overdueDays: 0,
    transitDays: 3, autopilot: false, autopilotMaxEur: 0, history: hist("2026-09-09", 21, 12, 6200, 0.6), aliases: {} },
];

export const customerById = (id: string) => customers.find((c) => c.id === id)!;

const L = (sku: string, qty: number, cid: string) => ({ sku, qty, price: netPrice(productBySku(sku), customerById(cid)) });

// Orders already booked and waiting for stock or for a container (they hold reservations).
export const bookedOrders: BookedOrder[] = [
  { id: "SO-24079", customerId: "C2", ref: "BR-1187", bookedOn: "2026-11-14", lines: [L("482-1173", 300, "C2"), L("482-1190", 800, "C2")] },
  { id: "SO-24086", customerId: "C3", ref: "BL-5521", bookedOn: "2026-11-19", lines: [L("615-4402", 1200, "C3"), L("615-4417", 1000, "C3")] },
  { id: "SO-24091", customerId: "C5", ref: "TDV-2291", bookedOn: "2026-11-22", lines: [L("482-1190", 1500, "C5"), L("482-1204", 240, "C5")] },
  { id: "SO-24097", customerId: "C6", ref: "DiO/11/208", bookedOn: "2026-11-25", lines: [L("482-1190", 600, "C6"), L("710-3340", 480, "C6")] },
  { id: "SO-24104", customerId: "C7", ref: "HL-PO-3390", bookedOn: "2026-11-27", lines: [L("482-1204", 1200, "C7")] },
  { id: "SO-24109", customerId: "C1", ref: "MÜ-77102", bookedOn: "2026-12-01", lines: [L("482-1190", 1000, "C1")] },
  { id: "SO-24112", customerId: "C4", ref: "DD-1452", bookedOn: "2026-12-02", lines: [L("482-1190", 500, "C4"), L("615-4417", 500, "C4")] },
];

export const messages: Message[] = [
  {
    id: "M-501", customerId: "C1", receivedAt: "2026-12-03T08:12", from: "Anja Weber <einkauf@hausgarten-mueller.example>",
    subject: "Bestellung KW 49", purpose: "order", channel: "excel", ref: "MÜ-77120", requested: "2026-12-18",
    attachment: { name: "Bestellung_KW49.xlsx", size: "18 KB" },
    body: "Guten Morgen,\n\nanbei unsere Bestellung für KW 49 als Excel-Datei. Bitte liefern Sie bis spätestens 18.12., der Weihnachtsaufbau steht an.\n\nBei der Emaille-Kanne bitte wieder die cremefarbene.\n\nDanke und viele Grüße\nAnja Weber\nEinkauf, Haus & Garten Müller GmbH",
    bodyEn: "Good morning,\n\nattached is our order for week 49 as an Excel file. Please deliver by 18 Dec at the latest, the Christmas set-up is coming.\n\nFor the enamel jug, the cream one again please.\n\nThanks and best regards\nAnja Weber\nPurchasing, Haus & Garten Müller GmbH",
    lines: [
      { code: "HG-44810", text: "Rührschüssel-Set Edelstahl 3-tlg.", qty: 290, readConf: 0.99 },
      { code: "HG-52210", text: "LED-Lichterkette 200 warmweiß außen", qty: 240, readConf: 0.99 },
      { code: eanOf("710-3340"), text: "Solar-Gartenleuchte 10er-Set", qty: 120, readConf: 0.98 },
      { code: "HG-44861", text: "Schneidebrett-Set Bambus 3-tlg.", qty: 480, price: 2.79, readConf: 0.99 },
      { text: "Emaille-Kanne 1,5 L creme", qty: 96, readConf: 0.98 },
    ],
  },
  {
    id: "M-502", customerId: "C2", receivedAt: "2026-12-03T07:50", from: "Tobias Brandt <t.brandt@kaufhaus-brandt.example>",
    subject: "Nachbestellung Werkzeug", purpose: "order", channel: "email", ref: "BR-1203", autoSo: "SO-24117",
    body: "Hallo zusammen,\n\nbitte wie immer liefern:\n820-1150 Bit-Set 32-tlg. – 400 Stück\n820-1188 Maßband 5 m – 600 Stück\n\nGruß\nTobias Brandt",
    bodyEn: "Hello all,\n\nplease deliver as usual:\n820-1150 bit set 32 pcs – 400 units\n820-1188 tape measure 5 m – 600 units\n\nRegards\nTobias Brandt",
    lines: [
      { code: "820-1150", text: "Bit-Set 32-tlg.", qty: 400, readConf: 0.99, src: "820-1150 Bit-Set 32-tlg. – 400 Stück" },
      { code: "820-1188", text: "Maßband 5 m", qty: 600, readConf: 0.99, src: "820-1188 Maßband 5 m – 600 Stück" },
    ],
  },
  {
    id: "M-503", customerId: "C3", receivedAt: "2026-12-03T08:31", from: "Julien Lefèvre <achats@bazar-lefevre.example>",
    subject: "Commande Noël magasin Lyon", purpose: "order", channel: "email", ref: "BL-5560", requested: "2026-12-15",
    body: "Bonjour,\n\nPour notre magasin de Lyon, merci de nous livrer :\n- 480 boules de Noël en verre 8 cm, champagne\n- 600 guirlandes étoiles en feutre 1,5 m\n\nLivraison souhaitée avant le 15 décembre.\n\nCordialement,\nJulien Lefèvre\nBazar Lefèvre SARL",
    bodyEn: "Hello,\n\nFor our Lyon shop, please deliver:\n- 480 glass Christmas baubles 8 cm, champagne\n- 600 felt star garlands 1.5 m\n\nDelivery wanted before 15 December.\n\nBest regards,\nJulien Lefèvre\nBazar Lefèvre SARL",
    lines: [
      { text: "boules de Noël en verre 8 cm, champagne", qty: 480, readConf: 0.98, src: "480 boules de Noël en verre 8 cm, champagne" },
      { text: "guirlandes étoiles en feutre 1,5 m", qty: 600, readConf: 0.98, src: "600 guirlandes étoiles en feutre 1,5 m" },
    ],
  },
  {
    id: "M-504", customerId: "C6", receivedAt: "2026-12-03T08:47", from: "Piotr Zieliński, field rep Poland",
    subject: "Nowak – zamówienie z showroomu", purpose: "order", channel: "photo", ref: "Showroom 03.12",
    attachment: { name: "IMG_4471.jpg", size: "2.4 MB" },
    body: "Zamówienie od Nowak z showroomu, zdjęcie listy w załączniku. Dostawa jak zwykle.\n\nPiotr",
    bodyEn: "Order from Nowak at the showroom, photo of the list attached. Delivery as usual.\n\nPiotr",
    lines: [
      { text: "lampki solarne 10 szt", qty: 240, readConf: 0.95 },
      { text: "rękawice ogrodowe", qty: 1200, readConf: 0.93 },
      { text: "doniczka 30 antracyt", qty: 360, readConf: 0.71 },
      { text: "miarka 5 m", qty: 600, readConf: 0.96 },
      { text: "wąż ogrodowy 15 m", qty: 100, readConf: 0.94 },
    ],
  },
  {
    id: "M-505", customerId: "C5", receivedAt: "2026-12-03T09:05", from: "Els de Vries <inkoop@tuincentrum-devries.example>",
    subject: "Levering bestelling TDV-2291?", purpose: "status", channel: "email", ref: "TDV-2291",
    body: "Goedemorgen,\n\nWanneer kunnen we onze bestelling TDV-2291 verwachten? We willen de bakmatten graag voor de feestdagen in de winkel hebben.\n\nMet vriendelijke groet,\nEls de Vries\nTuincentrum De Vries",
    bodyEn: "Good morning,\n\nWhen can we expect our order TDV-2291? We would like to have the baking mats in the shop before the holidays.\n\nKind regards,\nEls de Vries\nTuincentrum De Vries",
    lines: [],
  },
  {
    id: "M-506", customerId: "C7", receivedAt: "2026-12-03T09:20", from: "Tom Harper <tom.harper@harperlane.example>",
    subject: "Quote request: spring range", purpose: "quote", channel: "email", ref: "HL-RFQ-0412",
    body: "Hi,\n\nCould you quote for the following, delivered to our Leeds warehouse:\n\n2,000 glass storage jars 1L with bamboo lid\n1,200 bamboo cutting board sets (3 pcs)\n600 LED curtain lights 3x3m\n\nPlease include lead times. We're planning our spring range.\n\nThanks,\nTom Harper\nBuyer, Harper & Lane Home Ltd",
    bodyEn: "",
    lines: [
      { text: "glass storage jars 1L with bamboo lid", qty: 2000, readConf: 0.99, src: "2,000 glass storage jars 1L with bamboo lid" },
      { text: "bamboo cutting board sets (3 pcs)", qty: 1200, readConf: 0.99, src: "1,200 bamboo cutting board sets (3 pcs)" },
      { text: "LED curtain lights 3x3m", qty: 600, readConf: 0.99, src: "600 LED curtain lights 3x3m" },
    ],
  },
  {
    id: "M-507", customerId: "C4", receivedAt: "2026-12-03T09:38", from: "Marc Delvaux <commandes@delvaux-deco.example>",
    subject: "TR: Commande DD-1452", purpose: "order", channel: "email", ref: "DD-1452",
    body: "Bonjour,\n\nJe vous transfère la commande de Sophie envoyée hier, pouvez-vous la traiter ?\n\n500 tapis de cuisson silicone 40 x 30\n500 guirlandes étoiles feutre 1,5 m\n\nMerci,\nMarc Delvaux",
    bodyEn: "Hello,\n\nI am forwarding Sophie's order sent yesterday, can you process it?\n\n500 silicone baking mats 40 x 30\n500 felt star garlands 1.5 m\n\nThanks,\nMarc Delvaux",
    lines: [
      { text: "tapis de cuisson silicone 40 x 30", qty: 500, readConf: 0.99, src: "500 tapis de cuisson silicone 40 x 30" },
      { text: "guirlandes étoiles feutre 1,5 m", qty: 500, readConf: 0.99, src: "500 guirlandes étoiles feutre 1,5 m" },
    ],
  },
];

// Demo history for the dashboard (labelled as demo data in the UI).
export const matchedByWeek = [48, 52, 55, 59, 63, 66, 70, 72, 75, 78, 81, 83].map((v, i) => ({ week: `W${38 + i}`, value: v }));
export const ordersByDesk = [
  { label: "German desk", value: 46 }, { label: "French desk", value: 21 }, { label: "Benelux desk", value: 18 },
  { label: "Poland, field sales", value: 12 }, { label: "UK desk", value: 9 },
];
export interface SalesLedgerItem { date: string; customer: string; what: string; eur: number }
export const salesLedger: SalesLedgerItem[] = [
  { date: "2026-12-02", customer: "De Vries", what: "Price on order below agreement, corrected", eur: 184 },
  { date: "2026-12-01", customer: "Müller", what: "Duplicate order held", eur: 3120 },
  { date: "2026-12-01", customer: "Nowak", what: "Rounded to full cartons", eur: 96 },
  { date: "2026-11-27", customer: "Lefèvre", what: "Substitute offered for a sold-out item", eur: 1240 },
];
