import { describe, expect, it } from "vitest";
import { confirmationMail, dateIn, delayMail, quoteMail, statusMail } from "./drafts";
import { customerById } from "./data";
import type { Lang } from "./types";

const LANGS: Lang[] = ["EN", "DE", "FR", "NL", "PL"];
const lines = [
  { qty: 1500, sku: "482-1190", name: "Silicone baking mat 40 × 30 cm", price: 1.71, date: "2027-01-15", box: "MSKU4821930", eta: "2027-01-09" },
  { qty: 96, sku: "482-1223", name: "Enamel jug 1.5 L, sage green", price: 4.46, date: "2026-12-08", rounded: true, insteadOf: "Enamel jug 1.5 L, cream" },
];

describe("customer emails", () => {
  it("formats dates the local way", () => {
    expect(dateIn("2026-12-29", "EN")).toBe("Tue 29 December");
    expect(dateIn("2026-12-29", "DE")).toBe("Di., 29. Dezember");
    expect(dateIn("2026-12-29", "FR")).toBe("mar. 29 décembre");
    expect(dateIn("2026-12-29", "NL")).toBe("di 29 december");
    expect(dateIn("2026-12-29", "PL")).toBe("wt., 29 grudnia");
  });

  it("every template fills in, in every language", () => {
    const c = customerById("C5");
    for (const lang of LANGS) {
      const mails = [
        confirmationMail(c, lang, "SO-24118", "TDV-2291", lines, 2993.16, true),
        delayMail(c, lang, "SO-24091", "TDV-2291", [lines[0]], ["2026-12-28"], true),
        statusMail(c, lang, "SO-24091", "TDV-2291", lines, true),
      ];
      for (const m of mails) {
        expect(m.body, `${lang}: ${m.subject}`).not.toMatch(/undefined|NaN|null|\[object/);
        expect(m.body).toContain("Koopman International");
        expect(m.subject).toContain("SO-24");
      }
    }
  });

  it("uses local money and grouping", () => {
    const c = customerById("C1");
    const de = confirmationMail(c, "DE", "SO-24118", "MÜ-77120", lines, 2993.16, false).body.replace(/[\u00a0\u202f]/g, " ");
    expect(de).toContain("1.500 × 482-1190");
    expect(de).toContain("1,71 €");
    expect(de).toContain("Auftragswert: 2.993,16 € zzgl. MwSt.");
    expect(de).toContain("(statt Enamel jug 1.5 L, cream, ausverkauft)");
    expect(de.startsWith("Guten Tag Anja Weber,\n\nvielen Dank")).toBe(true);
  });

  it("tells the customer the old and the new date", () => {
    const fr = delayMail(customerById("C4"), "FR", "SO-24112", "DD-1452", [lines[0]], ["2026-12-28"], false).body.replace(/[\u00a0\u202f]/g, " ");
    expect(fr).toContain("désormais le ven. 15 janvier (au lieu du lun. 28 décembre)");
  });

  it("quotes in English with the volume note", () => {
    const q = quoteMail(customerById("C7"), "Q-2026-506", [{ ...lines[0], qty: 2004, price: 3.07, volume: true }], 6152.28, "2026-12-17");
    expect(q.body).toContain("valid until Thu 17 December");
    expect(q.body).toContain("(incl. 3% volume price)");
    expect(q.body).toContain("Volume price: 3% off from 1,000 units of one item.");
  });
});
