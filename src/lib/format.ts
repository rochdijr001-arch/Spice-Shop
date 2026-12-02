/** Groups thousands with a space: 1250 -> "1 250". */
function groupThousands(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** Money in Tunisian dinars, 3 decimals (millimes): 1250 -> "1 250,000 DT". */
export function fmtDT(n: number): string {
  const rounded = Math.round((Number(n) || 0) * 1000) / 1000;
  const [int = "0", dec = "000"] = Math.abs(rounded).toFixed(3).split(".");
  return `${rounded < 0 ? "-" : ""}${groupThousands(int)},${dec} DT`;
}

/** Weight: grams under 1 kg, otherwise kg with up to 3 decimals: 250 -> "250 g", 1250 -> "1,25 kg". */
export function fmtWeight(g: number): string {
  const grams = Math.round(Number(g) || 0);
  const sign = grams < 0 ? "-" : "";
  const abs = Math.abs(grams);
  if (abs < 1000) return `${sign}${abs} g`;
  const [int = "0", dec = ""] = (abs / 1000).toFixed(3).split(".");
  const trimmed = dec.replace(/0+$/, "");
  return `${sign}${groupThousands(int)}${trimmed ? `,${trimmed}` : ""} kg`;
}

/** Parses a "YYYY-MM-DD" date as a local calendar date (not UTC midnight). */
export function parseDay(day: string): Date {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** Whole days from today to `day` (negative when past). */
export function daysUntil(day: string, now = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parseDay(day).getTime() - today.getTime()) / 86400000);
}

export function fmtDate(isoOrDay: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDay) ? parseDay(isoOrDay) : new Date(isoOrDay);
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Receipt number shown to customers: 42 -> "V00042". */
export function saleNo(n: number): string {
  return `V${String(n).padStart(5, "0")}`;
}

/** Parses a user-typed decimal that may use a comma: "1,5" -> 1.5. NaN when empty/invalid. */
export function parseDecimal(s: string): number {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  return t === "" ? NaN : Number(t);
}
