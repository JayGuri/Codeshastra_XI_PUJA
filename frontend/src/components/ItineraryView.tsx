"use client";

import type { ReactNode } from "react";
import type { Day, Itinerary } from "@/lib/api";
import { addMinutes, dateRange, duration, money, plural, shortDate, tripDays } from "@/lib/format";
import { Alert, Badge, Card, cx } from "./ui";

const CATEGORY: Record<string, string> = {
  sight: "Sight",
  food: "Food",
  activity: "Activity",
  transport: "Transport",
  shopping: "Shopping",
  nightlife: "Nightlife",
  rest: "Rest",
};
const MODE: Record<string, string> = { flight: "Flight", train: "Train", bus: "Bus", car: "Car", ferry: "Ferry", other: "Travel" };

/** Map stop numbers per day: verified items with coordinates, numbered in order. Shared with the map. */
export function stopNumbers(day: Day): Map<string, number> {
  const out = new Map<string, number>();
  for (const it of day.items) if (it.verified && it.location) out.set(it.id, out.size + 1);
  return out;
}

/**
 * The whole plan as readable text: the map is a supplement, so everything it shows is also here.
 * Rendered as plain text only (never HTML) because it comes from a language model.
 */
export function ItineraryView({ it, onShowDay }: { it: Itinerary; onShowDay?: (day: number) => void }) {
  const cur = it.currency;
  const days = tripDays(it.start_date, it.end_date);
  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-3">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-soft">
          <span>
            {it.origin.name} to {it.destination.name}
            {it.destination.country ? `, ${it.destination.country}` : ""}
          </span>
          <span aria-hidden="true" className="text-rule">
            /
          </span>
          <span>{dateRange(it.start_date, it.end_date)}</span>
          <span aria-hidden="true" className="text-rule">
            /
          </span>
          <span>
            {plural(days, "day")}, {plural(it.travelers, "traveller")}
          </span>
        </p>
        <p className="max-w-[68ch] text-lg leading-relaxed">{it.summary}</p>
      </header>

      {it.warnings.length > 0 && (
        <Alert tone="notice" title="Check before you go">
          <ul className="list-disc pl-5">
            {it.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      )}

      <BudgetPanel it={it} />

      {it.getting_there && (
        <Section title="Getting there">
          <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col gap-1">
              <p className="font-semibold">
                {MODE[it.getting_there.mode] ?? "Travel"} from {it.origin.name}
                {it.getting_there.duration_hours != null && (
                  <span className="font-normal text-ink-soft"> , about {formatHours(it.getting_there.duration_hours)} each way</span>
                )}
              </p>
              <p className="max-w-[65ch] text-ink-soft">{it.getting_there.summary}</p>
            </div>
            <Cost amount={it.getting_there.est_cost_per_person} currency={cur} unit="per person, return" />
          </Card>
        </Section>
      )}

      <Section title="Day by day">
        <ol className="flex flex-col gap-10">
          {it.days.map((d) => (
            <DayBlock key={d.day} day={d} currency={cur} onShow={onShowDay} />
          ))}
        </ol>
      </Section>

      {it.lodging.length > 0 && (
        <Section title="Where to stay">
          <ul className="grid gap-3 md:grid-cols-2">
            {it.lodging.map((l) => (
              <li key={l.name} className="break-avoid">
                <Card className="flex h-full flex-col gap-2 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-xl">{l.name}</p>
                      <p className="text-sm text-ink-soft">{l.area}</p>
                    </div>
                    {!l.verified && <UnverifiedBadge place={l} />}
                  </div>
                  <p className="flex-1 text-ink-soft">{l.why}</p>
                  <Cost amount={l.est_cost_per_night} currency={cur} unit="per night, whole group" />
                </Card>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(it.tips.length > 0 || it.packing.length > 0) && (
        <div className="grid gap-10 md:grid-cols-2">
          {it.tips.length > 0 && (
            <Section title="Tips">
              <ul className="flex flex-col gap-2">
                {it.tips.map((t, i) => (
                  <li key={i} className="flex gap-3">
                    <span aria-hidden="true" className="mt-2.5 h-px w-4 shrink-0 bg-vermilion" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {it.packing.length > 0 && (
            <Section title="Packing list">
              <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {it.packing.map((p, i) => (
                  <li key={i} className="flex gap-2.5">
                    <span aria-hidden="true" className="mt-1.5 size-3.5 shrink-0 rounded-sm border border-ink/50" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}

      {it.sources.length > 0 && (
        <Section title="Sources">
          <ul className="flex flex-col gap-1.5 text-sm">
            {it.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline decoration-rule underline-offset-4 hover:decoration-ink">
                  {s.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-ink-faint">
            Place locations © OpenStreetMap contributors. Weather from Open-Meteo. Plan text drafted by a language model; check opening hours and prices
            before you go.
          </p>
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-2xl sm:text-3xl">{title}</h2>
      {children}
    </section>
  );
}

function DayBlock({ day, currency, onShow }: { day: Day; currency: string; onShow?: (d: number) => void }) {
  const stops = stopNumbers(day);
  const total = day.items.reduce((s, i) => s + i.est_cost_per_person, 0);
  return (
    <li id={`day-${day.day}`} className="scroll-mt-24">
      <article aria-labelledby={`day-${day.day}-title`} className="flex flex-col gap-4">
        <header className="flex flex-col gap-2 border-b border-ink/80 pb-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 id={`day-${day.day}-title`} className="flex flex-wrap items-baseline gap-x-3 text-2xl">
              <span>Day {day.day}</span>
              <span className="font-sans text-base font-semibold text-ink-soft">{shortDate(day.date)}</span>
            </h3>
            <p className="mt-1 font-semibold">{day.theme}</p>
            <p className="text-sm text-ink-soft">{day.area}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {day.weather && <WeatherChip w={day.weather} />}
            {onShow && stops.size > 0 && (
              <button
                type="button"
                onClick={() => onShow(day.day)}
                className="no-print h-9 rounded-full border border-ink/25 px-3 text-sm font-semibold hover:border-ink"
              >
                Show on map<span className="sr-only">: day {day.day}</span>
              </button>
            )}
          </div>
        </header>
        <ol className="relative flex flex-col">
          {day.items.map((item, i) => {
            const n = stops.get(item.id);
            const last = i === day.items.length - 1;
            return (
              <li key={item.id} className="break-avoid relative grid grid-cols-[3.25rem_1fr] gap-x-3 sm:grid-cols-[4.5rem_2rem_1fr]">
                <div className="tabular pt-1 text-sm leading-tight font-semibold sm:text-right">
                  <span>{item.start_time}</span>
                  <span className="block font-normal text-ink-faint">{addMinutes(item.start_time, item.duration_minutes)}</span>
                </div>
                <div className="relative hidden justify-center sm:flex" aria-hidden="true">
                  {!last && <span className="absolute top-8 bottom-0 border-l-2 border-dashed border-ink/25" />}
                  <span
                    className={cx(
                      "relative z-10 mt-0.5 grid size-7 place-items-center rounded-full font-display text-sm",
                      n ? "border-[1.5px] border-ink bg-marigold text-ink" : "border-[1.5px] border-dashed border-ink/50 bg-paper",
                    )}
                  >
                    {n ?? ""}
                  </span>
                </div>
                <div className={cx("flex flex-col gap-1.5", !last && "pb-6")}>
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <h4 className="font-semibold">
                      {n && <span className="sr-only">Map stop {n}: </span>}
                      {item.title}
                    </h4>
                    <Cost amount={item.est_cost_per_person} currency={currency} unit="per person" compact />
                  </div>
                  <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
                    <span>{item.place_name}</span>
                    <Badge>{CATEGORY[item.category] ?? item.category}</Badge>
                    <span className="text-ink-faint">{duration(item.duration_minutes)}</span>
                    {!item.verified && <UnverifiedBadge place={item} />}
                  </p>
                  <p className="max-w-[65ch]">{item.description}</p>
                </div>
              </li>
            );
          })}
        </ol>
        {total > 0 && (
          <p className="text-right text-sm text-ink-soft">
            Activities and food this day: <span className="tabular font-semibold text-ink">≈ {money(total, currency)}</span> per person (estimate)
          </p>
        )}
      </article>
    </li>
  );
}

function WeatherChip({ w }: { w: NonNullable<Day["weather"]> }) {
  const temp =
    w.temp_min_c != null && w.temp_max_c != null
      ? `${Math.round(w.temp_min_c)}–${Math.round(w.temp_max_c)} °C`
      : w.temp_max_c != null
        ? `up to ${Math.round(w.temp_max_c)} °C`
        : null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 rounded-full border border-ink/15 bg-card px-3 py-1 text-sm">
      <span className="font-semibold">{w.summary}</span>
      {temp && <span className="tabular">{temp}</span>}
      {w.precip_mm != null && w.precip_mm > 0 && <span className="tabular text-ink-soft">{Math.round(w.precip_mm)} mm rain</span>}
      <span className="text-ink-faint">{w.source === "forecast" ? "forecast" : "typical for these dates"}</span>
    </p>
  );
}

/** `unchecked`: the map service was unavailable, so existence wasn't checked; otherwise it wasn't found. */
function UnverifiedBadge({ place }: { place: { verified: boolean; unchecked?: boolean } }) {
  return place.unchecked ? (
    <Badge tone="marigold" title="The map service was unavailable when this plan was made, so this place wasn't checked.">
      Couldn&apos;t check on map
    </Badge>
  ) : (
    <Badge tone="danger" title="We couldn't find this place on OpenStreetMap near the destination. Check it before you go.">
      Not found on map
    </Badge>
  );
}

function Cost({ amount, currency, unit, compact }: { amount: number; currency: string; unit: string; compact?: boolean }) {
  if (amount <= 0)
    return <span className={cx("text-sm font-semibold text-leaf", !compact && "self-start")}>Free or no cost estimated</span>;
  return (
    <span className={cx("flex flex-col text-right", !compact && "self-start sm:items-end")}>
      <span className="tabular font-semibold">≈ {money(amount, currency)}</span>
      <span className="text-xs text-ink-faint">{unit}, estimate</span>
    </span>
  );
}

function formatHours(h: number) {
  const m = Math.round(h * 60);
  return duration(m);
}

const PARTS = [
  ["transport", "Getting there and around"],
  ["lodging", "Stays"],
  ["food", "Food"],
  ["activities", "Activities"],
  ["other", "Other"],
] as const;

export function BudgetPanel({ it }: { it: Itinerary }) {
  const b = it.budget;
  const diff = Math.abs(b.total_budget - b.estimated_total);
  const max = Math.max(...PARTS.map(([k]) => b.breakdown[k]), 1);
  return (
    <section aria-labelledby="budget-title" className="break-avoid">
      <Card className="flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="budget-title" className="text-2xl sm:text-3xl">
            Budget
          </h2>
          <Badge tone={b.status === "under" ? "success" : "danger"} className="text-sm">
            {b.status === "under" ? `${money(diff, b.currency)} under budget` : `${money(diff, b.currency)} over budget`}
          </Badge>
        </div>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-ink-soft">Estimated total</dt>
            <dd className="tabular font-display text-2xl sm:text-3xl">{money(b.estimated_total, b.currency)}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-soft">Your budget</dt>
            <dd className="tabular font-display text-2xl sm:text-3xl">{money(b.total_budget, b.currency)}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-soft">Per person</dt>
            <dd className="tabular font-display text-2xl sm:text-3xl">{money(b.per_person, b.currency)}</dd>
          </div>
        </dl>
        <table className="w-full text-sm">
          <caption className="sr-only">Estimated cost by category</caption>
          <tbody>
            {PARTS.map(([k, label]) => (
              <tr key={k} className="border-t border-rule">
                <th scope="row" className="w-40 py-2 pr-3 text-left font-medium sm:w-56">
                  {label}
                </th>
                <td className="hidden py-2 pr-4 sm:table-cell" aria-hidden="true">
                  <span className="block h-2 rounded-full bg-paper-deep">
                    <span className="block h-2 rounded-full bg-ink" style={{ width: `${(b.breakdown[k] / max) * 100}%` }} />
                  </span>
                </td>
                <td className="tabular py-2 text-right font-semibold">{money(b.breakdown[k], b.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm text-ink-faint">
          All costs are estimates, not quotes. The totals are added up by code from the plan&apos;s estimates for travel, stays (per night for the
          group), food and activities (per person), for {plural(it.travelers, "traveller")}.
        </p>
      </Card>
    </section>
  );
}
