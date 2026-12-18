// Client-side validation for the planner. Mirrors TripRequest in backend/app/schemas.py plus the
// product limits the server reports in /api/meta (trip length, travellers, days ahead).
import type { BudgetTier, GroupType, Pace, TripRequest } from "./api";
import { addDays, tripDays } from "./format";

export type PlanForm = {
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  travelers: string;
  group_type: GroupType | "";
  budget_tier: BudgetTier | "";
  budget: string;
  currency: string;
  pace: Pace;
  interests: string[];
  notes: string;
};

export type Limits = { max_trip_days: number; max_travelers: number; max_days_ahead: number };
export const DEFAULT_LIMITS: Limits = { max_trip_days: 14, max_travelers: 20, max_days_ahead: 365 };
export const NOTES_MAX = 1000;
// Mirrors /api/meta, so the form works before the API answers (a sleeping free-tier host takes ~a minute).
export const DEFAULT_INTERESTS = [
  "Culture & history", "Food & drink", "Nature & outdoors", "Adventure", "Beaches", "Nightlife", "Shopping", "Art & museums",
  "Architecture", "Spirituality", "Wildlife", "Photography", "Wellness", "Local markets", "Festivals", "Family fun",
];
export const DEFAULT_CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "THB", "JPY", "AUD", "CAD"];

export type Errors = Partial<Record<keyof PlanForm, string>>;

export const STEPS = [
  { title: "Where & when", fields: ["origin", "destination", "start_date", "end_date"] },
  { title: "Who's going", fields: ["group_type", "travelers"] },
  { title: "Budget & style", fields: ["budget_tier", "budget", "currency", "pace"] },
  { title: "What you enjoy", fields: ["interests"] },
  { title: "Your requirements", fields: ["notes"] },
  { title: "Review", fields: [] },
] as const satisfies readonly { title: string; fields: readonly (keyof PlanForm)[] }[];

export const emptyForm = (): PlanForm => ({
  origin: "",
  destination: "",
  start_date: "",
  end_date: "",
  travelers: "2",
  group_type: "",
  budget_tier: "",
  budget: "",
  currency: "INR",
  pace: "balanced",
  interests: [],
  notes: "",
});

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Every problem with the form, keyed by field. `today` is "YYYY-MM-DD" in the user's time zone. */
export function validatePlan(f: PlanForm, today: string, limits: Limits = DEFAULT_LIMITS): Errors {
  const e: Errors = {};
  const place = (v: string, label: string) => {
    const t = v.trim();
    if (!t) return `Enter ${label}.`;
    if (t.length < 2) return `${label[0].toUpperCase()}${label.slice(1)} must be at least 2 characters.`;
    if (t.length > 120) return "Keep it under 120 characters.";
  };
  e.origin = place(f.origin, "where you're starting from");
  e.destination = place(f.destination, "a destination");

  const latest = addDays(today, limits.max_days_ahead);
  if (!ISO.test(f.start_date)) e.start_date = "Choose a start date.";
  else if (f.start_date < today) e.start_date = "The start date can't be in the past.";
  else if (f.start_date > latest) e.start_date = `Plan up to ${limits.max_days_ahead} days ahead.`;

  if (!ISO.test(f.end_date)) e.end_date = "Choose an end date.";
  else if (ISO.test(f.start_date)) {
    if (f.end_date < f.start_date) e.end_date = "The trip must end on or after the start date.";
    else if (tripDays(f.start_date, f.end_date) > limits.max_trip_days)
      e.end_date = `Trips can be up to ${limits.max_trip_days} days long.`;
  }

  if (!f.group_type) e.group_type = "Choose who's travelling.";
  const n = Number(f.travelers);
  if (!/^\d+$/.test(f.travelers.trim()) || n < 1 || n > limits.max_travelers)
    e.travelers = `Enter a whole number from 1 to ${limits.max_travelers}.`;

  if (!f.budget_tier) e.budget_tier = "Choose a travel style.";
  const b = Number(f.budget.replace(/,/g, ""));
  if (!f.budget.trim()) e.budget = "Enter a total budget.";
  else if (!Number.isFinite(b) || b <= 0) e.budget = "Enter an amount greater than zero.";
  else if (b > 100_000_000) e.budget = "That budget is too large.";
  if (!/^[A-Z]{3}$/.test(f.currency)) e.currency = "Choose a currency.";

  if (f.interests.length < 1) e.interests = "Pick at least one interest.";
  else if (f.interests.length > 8) e.interests = "Pick up to 8 interests.";
  else if (f.interests.some((i) => i.trim().length < 2 || i.trim().length > 40))
    e.interests = "Each interest must be 2 to 40 characters.";

  if (f.notes.length > NOTES_MAX) e.notes = `Keep requirements under ${NOTES_MAX} characters (${f.notes.length} now).`;

  for (const k of Object.keys(e) as (keyof PlanForm)[]) if (!e[k]) delete e[k];
  return e;
}

export const stepErrors = (step: number, all: Errors): Errors =>
  Object.fromEntries(STEPS[step].fields.filter((k) => all[k]).map((k) => [k, all[k]]));

export function toRequest(f: PlanForm): TripRequest {
  return {
    origin: f.origin.trim(),
    destination: f.destination.trim(),
    start_date: f.start_date,
    end_date: f.end_date,
    travelers: Number(f.travelers),
    group_type: f.group_type as GroupType,
    budget_tier: f.budget_tier as BudgetTier,
    budget: Number(f.budget.replace(/,/g, "")),
    currency: f.currency,
    pace: f.pace,
    interests: f.interests.map((i) => i.trim()),
    notes: f.notes.trim(),
  };
}

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024; // larger photos are shrunk before upload (lib/photo.ts)

/** Client-side check before upload; the server validates again by decoding the image. */
export function checkPhoto(file: { type: string; size: number }): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return "Choose a JPEG, PNG or WebP image.";
  if (file.size > MAX_PHOTO_BYTES) return `That photo is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 20 MB.`;
  return null;
}
