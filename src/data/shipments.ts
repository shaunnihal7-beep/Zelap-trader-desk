// Synthetic demo shipments. Each one plants a specific problem (or none) for the demo story.
import type { Shipment } from "../types";
import { buildShipment, type ShipmentSpec } from "./build";
import { supplierById } from "./suppliers";

const FOOD = "Food contact (EU 1935/2004)";
const CE = "CE / RoHS conformity";
const EN71 = "EN 71 toy safety";

const mk = (s: Omit<ShipmentSpec, "supplierName">): Shipment => buildShipment({ ...s, supplierName: supplierById(s.supplier).name });

const bowls = [
  { sku: "482-1173", code: "NH-MB3S", desc: "Stainless steel mixing bowl set, 3 pcs", qty: 6000, price: 2.06, perCtn: 25 },
  { sku: "482-1190", code: "NH-SBM40", desc: "Silicone baking mat 40 × 30 cm", qty: 9600, price: 0.88, perCtn: 50 },
  { sku: "482-1204", code: "NH-GJ1B", desc: "Glass storage jar 1 L, bamboo lid", qty: 4800, price: 1.72, perCtn: 12 },
];

export const baseShipments: Shipment[] = [
  // Hero: price above PO and 2 cartons short, found at sea.
  mk({ id: "SH-1001", po: "4500-18731", supplier: "S1", buyer: "Sanne Bakker", group: "Cooking, dining & baking",
    container: "MSKU4821930", vessel: "Nordic Meridian", origin: "Ningbo", etd: "2026-11-12", eta: "2026-12-19",
    lines: bowls, kg: 9840, docsOn: "2026-11-15", certs: [FOOD],
    inv: { number: "NH-2026-1241", price: { "482-1173": 2.14 } },
    pl: { qty: { "482-1173": 5950 } } }),

  // Container number transposed on the bill of lading.
  mk({ id: "SH-1002", po: "4500-18744", supplier: "S2", buyer: "Joris Visser", group: "Electronics",
    container: "TGHU7731052", vessel: "Hanse Coral", origin: "Shenzhen (Yantian)", etd: "2026-11-20", eta: "2026-12-28",
    lines: [
      { sku: "530-2210", code: "BL-LED200W", desc: "LED string lights 200, warm white, outdoor", qty: 7200, price: 3.45, perCtn: 24 },
      { sku: "530-2234", code: "BL-CUR3X3", desc: "LED curtain light 3 × 3 m, timer", qty: 3600, price: 5.9, perCtn: 12 },
    ], kg: 8120, docsOn: "2026-11-23", certs: [CE],
    inv: { number: "BLE-26-0918" }, bl: { container: "TGHU7731025" } }),

  // Food-contact certificate missing, arriving in 8 days.
  mk({ id: "SH-1003", po: "4500-18702", supplier: "S5", buyer: "Sanne Bakker", group: "Cooking, dining & baking",
    container: "CMAU5510287", vessel: "Lys Horizon", origin: "Guangzhou (Nansha)", etd: "2026-11-04", eta: "2026-12-11",
    lines: [
      { sku: "482-0877", code: "KC-NSP28", desc: "Non-stick frying pan 28 cm", qty: 3000, price: 4.85, perCtn: 10 },
      { sku: "482-0881", code: "KC-SPT5", desc: "Silicone kitchen utensil set, 5 pcs", qty: 6000, price: 1.62, perCtn: 30 },
    ], kg: 7350, docsOn: "2026-11-07", certs: [FOOD], certsReceived: [],
    inv: { number: "KCI-2026-3307" } }),

  // Packing list not received yet; Christmas range.
  mk({ id: "SH-1004", po: "4500-18759", supplier: "S3", buyer: "Mila de Groot", group: "Christmas",
    container: "OOLU8834410", vessel: "Orient Pearl", origin: "Ningbo", etd: "2026-11-27", eta: "2027-01-06",
    lines: [
      { sku: "615-4402", code: "YF-BAU80", desc: "Glass baubles 8 cm, set of 12, champagne", qty: 8400, price: 1.95, perCtn: 24 },
      { sku: "615-4417", code: "YF-STR15", desc: "Felt star garland 1.5 m", qty: 12000, price: 0.74, perCtn: 100 },
    ], kg: 5620, docsOn: "2026-11-30", certs: [EN71],
    inv: { number: "YFD-26-1180" }, pl: null }),

  // Arrived, matched, ready to book.
  mk({ id: "SH-1005", po: "4500-18690", supplier: "S4", buyer: "Thijs Mulder", group: "Garden",
    container: "MSCU6620914", vessel: "Baltic Wren", origin: "Xiamen", etd: "2026-10-22", eta: "2026-11-28",
    lines: [
      { sku: "710-3305", code: "GL-PLT30", desc: "Plant pot 30 cm, recycled plastic, anthracite", qty: 9000, price: 1.38, perCtn: 30 },
      { sku: "710-3318", code: "GL-HOS15", desc: "Garden hose 15 m with spray nozzle", qty: 2400, price: 4.2, perCtn: 8 },
    ], kg: 10650, docsOn: "2026-10-25",
    inv: { number: "GLX-1026-77" }, gr: { on: "2026-12-01" } }),

  // Booked into the ERP.
  mk({ id: "SH-1006", po: "4500-18688", supplier: "S6", buyer: "Thijs Mulder", group: "Tools", booked: true,
    container: "HLXU3307761", vessel: "Nordic Meridian", origin: "Qingdao", etd: "2026-10-18", eta: "2026-11-24",
    lines: [
      { sku: "820-1150", code: "HT-SD32", desc: "Screwdriver bit set, 32 pcs", qty: 6000, price: 2.35, perCtn: 40 },
      { sku: "820-1162", code: "HT-HM16", desc: "Claw hammer 16 oz, fibreglass", qty: 3000, price: 2.9, perCtn: 20 },
    ], kg: 9200, docsOn: "2026-10-21", inv: { number: "HYT-6510" }, gr: { on: "2026-11-26" } }),

  // Earlier, booked shipment whose invoice gets sent again (see SH-1007).
  mk({ id: "SH-0998", po: "4500-18610", supplier: "S1", buyer: "Sanne Bakker", group: "Cooking, dining & baking", booked: true,
    container: "MSKU4790115", vessel: "Lys Horizon", origin: "Ningbo", etd: "2026-10-02", eta: "2026-11-08",
    lines: [{ sku: "482-1215", code: "NH-CB3", desc: "Bamboo cutting board set, 3 pcs", qty: 4800, price: 1.75, perCtn: 16 }],
    kg: 8600, docsOn: "2026-10-05", certs: [FOOD], inv: { number: "NH-2026-1187" }, gr: { on: "2026-11-10" } }),

  // Duplicate: same lines and total as NH-2026-1187, new invoice number.
  mk({ id: "SH-1007", po: "4500-18766", supplier: "S1", buyer: "Sanne Bakker", group: "Cooking, dining & baking",
    container: "MSKU4833342", vessel: "Hanse Coral", origin: "Ningbo", etd: "2026-11-21", eta: "2026-12-29",
    lines: [{ sku: "482-1215", code: "NH-CB3", desc: "Bamboo cutting board set, 3 pcs", qty: 4800, price: 1.75, perCtn: 16 }],
    kg: 8600, docsOn: "2026-11-24", certs: [FOOD], inv: { number: "NH-2026-1262" } }),

  // Price creep: within tolerance, but rising order after order.
  mk({ id: "SH-1008", po: "4500-18751", supplier: "S2", buyer: "Joris Visser", group: "Electronics",
    container: "TGHU7740318", vessel: "Orient Pearl", origin: "Shenzhen (Yantian)", etd: "2026-11-24", eta: "2027-01-02",
    lines: [{ sku: "530-2241", code: "BL-NL6", desc: "LED night light with sensor, 6-pack", qty: 9600, price: 1.27, perCtn: 48 }],
    kg: 4100, docsOn: "2026-11-26", certs: [CE], inv: { number: "BLE-26-0931" } }),

  // Clean, at sea.
  mk({ id: "SH-1009", po: "4500-18738", supplier: "S4", buyer: "Thijs Mulder", group: "Garden",
    container: "MSCU6651203", vessel: "Baltic Wren", origin: "Xiamen", etd: "2026-11-15", eta: "2026-12-22",
    lines: [
      { sku: "710-3340", code: "GL-SOL10", desc: "Solar garden light, set of 10", qty: 4800, price: 3.1, perCtn: 12 },
      { sku: "710-3352", code: "GL-GLV3", desc: "Garden gloves, 3 pairs", qty: 12000, price: 0.92, perCtn: 120 },
    ], kg: 6900, docsOn: "2026-11-18", inv: { number: "GLX-1126-81" } }),

  // Clean, arriving in 3 days.
  mk({ id: "SH-1010", po: "4500-18697", supplier: "S6", buyer: "Thijs Mulder", group: "Tools",
    container: "HLXU3341098", vessel: "Lys Horizon", origin: "Qingdao", etd: "2026-10-30", eta: "2026-12-06",
    lines: [{ sku: "820-1188", code: "HT-TM5", desc: "Tape measure 5 m, magnetic hook", qty: 12000, price: 0.98, perCtn: 60 }],
    kg: 7400, docsOn: "2026-11-02", inv: { number: "HYT-6544" } }),

  // Gross weight differs 18% between packing list and bill of lading.
  mk({ id: "SH-1011", po: "4500-18762", supplier: "S3", buyer: "Mila de Groot", group: "Christmas",
    container: "OOLU8851176", vessel: "Orient Pearl", origin: "Ningbo", etd: "2026-11-26", eta: "2026-12-31",
    lines: [{ sku: "615-4430", code: "YF-TRE180", desc: "Artificial Christmas tree 180 cm, hinged", qty: 1200, price: 18.4, perCtn: 1 }],
    kg: 6420, docsOn: "2026-11-29", inv: { number: "YFD-26-1176" }, bl: { kg: 7580 } }),

  // Arrived: warehouse counted one carton fewer than invoiced.
  mk({ id: "SH-1012", po: "4500-18695", supplier: "S5", buyer: "Sanne Bakker", group: "Cooking, dining & baking",
    container: "CMAU5498832", vessel: "Hanse Coral", origin: "Guangzhou (Nansha)", etd: "2026-10-24", eta: "2026-11-30",
    lines: [
      { sku: "482-0902", code: "KC-CI24", desc: "Cast iron casserole 24 cm, enamelled", qty: 1200, price: 12.6, perCtn: 4 },
      { sku: "482-0915", code: "KC-KN5", desc: "Kitchen knife set, 5 pcs, with block", qty: 2400, price: 6.75, perCtn: 6 },
    ], kg: 11800, docsOn: "2026-10-27", certs: [FOOD], inv: { number: "KCI-2026-3271" },
    gr: { on: "2026-12-02", qty: { "482-0902": 1196 } } }),

  // Clean, far out.
  mk({ id: "SH-1013", po: "4500-18770", supplier: "S2", buyer: "Joris Visser", group: "Electronics",
    container: "TGHU7752264", vessel: "Nordic Meridian", origin: "Shenzhen (Yantian)", etd: "2026-12-01", eta: "2027-01-09",
    lines: [{ sku: "530-2260", code: "BL-PB10", desc: "Power bank 10,000 mAh, USB-C", qty: 4800, price: 6.2, perCtn: 40 }],
    kg: 3900, docsOn: "2026-12-02", certs: [CE], inv: { number: "BLE-26-0955" } }),
];

// The shipment that "arrives" during the live intake demo.
export const intakeShipment: Shipment = mk({
  id: "SH-1014", po: "4500-18781", supplier: "S3", buyer: "Mila de Groot", group: "Christmas",
  container: "OOLU8867043", vessel: "Baltic Wren", origin: "Ningbo", etd: "2026-12-01", eta: "2027-01-08",
  lines: [
    { sku: "615-4451", code: "YF-LNT30", desc: "Metal lantern 30 cm with LED candle", qty: 3600, price: 4.15, perCtn: 12 },
    { sku: "615-4463", code: "YF-WRT40", desc: "Christmas wreath 40 cm, pine cones", qty: 2400, price: 3.6, perCtn: 8 },
  ], kg: 5200, docsOn: "2026-12-03", certs: [EN71],
  inv: { number: "YFD-26-1203", price: { "615-4451": 4.39 } },
  pl: { qty: { "615-4463": 2376 } },
});

// Earlier unit prices per supplier item, used by the price-creep watch.
export const priceHistory: Record<string, { po: string; date: string; price: number }[]> = {
  "S2:530-2241": [
    { po: "4500-17702", date: "2026-02-10", price: 1.24 },
    { po: "4500-17855", date: "2026-03-24", price: 1.245 },
    { po: "4500-18011", date: "2026-05-06", price: 1.25 },
    { po: "4500-18190", date: "2026-06-19", price: 1.255 },
    { po: "4500-18344", date: "2026-08-03", price: 1.26 },
    { po: "4500-18520", date: "2026-09-21", price: 1.265 },
  ],
};
