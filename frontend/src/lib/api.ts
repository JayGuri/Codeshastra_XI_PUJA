import type { components } from "./api/schema";

type S = components["schemas"];
export type User = S["UserOut"];
export type Meta = S["MetaOut"];
export type TripRequest = S["TripRequest"];
export type TripOut = S["TripOut"];
export type TripSummary = S["TripSummary"];
export type Progress = S["Progress"];
export type Itinerary = S["Itinerary"];
export type Day = S["Day"];
export type Item = S["Item"];
export type Message = S["MessageOut"];
export type RefineOut = S["RefineOut"];
export type Version = S["VersionOut"];
export type SharedTrip = S["SharedTripOut"];
export type Listing = S["ListingOut"];
export type ListingDetail = S["ListingDetail"];
export type ListingPage = S["ListingPage"];
export type ListingIn = S["ListingIn"];
export type Entry = S["EntryOut"];
export type Photo = S["PhotoOut"];
export type Place = S["Place"];
export type GroupType = TripRequest["group_type"];
export type BudgetTier = TripRequest["budget_tier"];
export type Pace = TripRequest["pace"];

/** A failed API call. `fields` maps a request field ("interests.0") to the server's message. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

const FALLBACK: Record<number, string> = {
  401: "Please sign in to continue.",
  404: "We couldn't find that.",
  413: "That file is too large.",
  429: "Too many requests. Wait a moment and try again.",
  502: "The planning service isn't reachable right now. Try again in a moment.",
  503: "This feature isn't available right now.",
};

/**
 * Calls the backend through the same-origin /api proxy. JSON in, JSON out; FormData is sent as is.
 * Throws ApiError with the server's message, or a plain-language fallback.
 */
export async function api<T>(
  path: string,
  { method = "GET", body, signal }: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const init: RequestInit = { method, signal, credentials: "same-origin", headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "content-type": "application/json" };
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "network_error", "You appear to be offline. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (res.ok) return data as T;

  const err = data?.error;
  const fields: Record<string, string> = {};
  if (Array.isArray(err?.details)) {
    for (const d of err.details) if (d?.field && d?.message && !fields[d.field]) fields[d.field] = d.message;
  }
  throw new ApiError(
    res.status,
    err?.code ?? "error",
    err?.message ?? FALLBACK[res.status] ?? `Something went wrong (${res.status}). Try again.`,
    fields,
  );
}

export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Try again.";
