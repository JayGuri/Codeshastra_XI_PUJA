// Formatting for money, dates and times. Dates from the API are calendar dates ("2027-02-12"):
// they are parsed as local dates so a traveller in any time zone sees the same day.

const moneyFormats = new Map<string, Intl.NumberFormat>();

/** "₹27,450" for INR (Indian digit grouping: ₹1,25,000), locale-aware for other currencies. */
export function money(amount: number, currency = "INR"): string {
  let f = moneyFormats.get(currency);
  if (!f) {
    try {
      f = new Intl.NumberFormat(currency === "INR" ? "en-IN" : undefined, {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      });
    } catch {
      f = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
    }
    moneyFormats.set(currency, f);
  }
  return f.format(Math.round(amount));
}

export function parseDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** "2027-02-12" for a local Date. */
export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  const d = parseDate(iso);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

/** Inclusive number of days from start to end (same day = 1). */
export function tripDays(start: string, end: string): number {
  return Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / 86_400_000) + 1;
}

const dayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" });
const fullFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** "Fri, 12 Feb" */
export const shortDate = (iso: string) => dayFmt.format(parseDate(iso));
/** "12 Feb 2027" */
export const longDate = (iso: string) => fullFmt.format(parseDate(iso));

/** "12 – 14 Feb 2027", "28 Feb – 2 Mar 2027", "30 Dec 2026 – 2 Jan 2027" */
export function dateRange(start: string, end: string): string {
  const a = parseDate(start);
  const b = parseDate(end);
  if (start === end) return fullFmt.format(a);
  const sameYear = a.getFullYear() === b.getFullYear();
  const sameMonth = sameYear && a.getMonth() === b.getMonth();
  const left = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: sameMonth ? undefined : "short",
    year: sameYear ? undefined : "numeric",
  }).format(a);
  return `${left} – ${fullFmt.format(b)}`;
}

/** "08:30" + 90 → "10:00" (wraps past midnight). */
export function addMinutes(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** 90 → "1 h 30 min", 45 → "45 min", 120 → "2 h" */
export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Relative time for timestamps: "just now", "5 min ago", "3 h ago", else a date. */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return fullFmt.format(new Date(iso));
}
