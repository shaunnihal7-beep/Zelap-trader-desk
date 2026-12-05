// Rebrand the demo for a new prospect by editing this file only.
export const config = {
  clientName: "Koopman International",
  clientShort: "Koopman",
  warehouse: "DC Emmeloord",
  port: "Rotterdam",
  productName: "Trade Desk",
  vendor: "Zelap",
  // Fixed "today" so every countdown and ETA in the demo stays stable.
  today: "2026-12-03",
  // Sales Inbox Agent (Tool 2)
  sales: {
    portToDcDays: 4, // working days from port arrival to free stock at the DC
    landedFactor: 1.25, // supplier price × this = landed cost (freight, duty, handling)
    marginFloor: 0.2,
    creditOverdueDays: 30,
    duplicateDays: 14,
    volumeBreak: { units: 1000, pct: 3 }, // quotes only
    autopilotConfidence: 0.97,
    reviewConfidence: 0.9,
    quoteValidDays: 14,
    christmasCutoff: "12-18", // later deliveries miss most stores' Christmas selling window
    // shortcut: fixed NL/DE holidays only; move to a per-country calendar for live use.
    holidays: ["12-25", "12-26", "01-01"],
  },
  // Stock & Season Planner (Tool 3)
  planner: {
    holdingPct: 0.25, // cost of holding stock, per year, as a share of its landed value
    serviceZ: { A: 2.05, B: 1.65, C: 1.28 }, // safety stock for 98% / 95% / 90% of weeks without a stock-out
    coverWeeks: 8, // a reorder covers the lead time plus this many weeks
    horizonWeeks: 26,
    containerCbm: 67, // usable volume of a 40 ft high-cube container
    freightPerContainer: 3200, // Asia → Rotterdam, all-in, demo value
    avgDiscount: 0.21, // average customer discount off list: the selling price the plan uses
    // Assumed price response to a markdown (weekly sales multiplier). Replaced by Koopman's own markdown history in the pilot.
    markdownLift: { 15: 1.8, 30: 2.8, 50: 4.2 } as Record<number, number>,
    clearancePct: 0.35, // a stock buyer pays this share of landed cost
    seasonPlanPct: 0.95, // planned sell-through by the end of the season
  },
};
