const money = (d: number) => new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", minimumFractionDigits: d, maximumFractionDigits: d });
export const eur = (n: number, decimals = 2) => money(decimals).format(n);
export const eur0 = (n: number) => money(0).format(n);
export const num = (n: number) => new Intl.NumberFormat("en-IE").format(n);
export const pct = (ratio: number) => `${ratio > 0 ? "+" : ""}${(ratio * 100).toFixed(1)}%`;
export const day = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const dayLong = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
