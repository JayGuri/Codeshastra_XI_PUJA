"use client";

import type { CSSProperties, ReactNode } from "react";
import type { Day, Itinerary } from "@/lib/api";
import { addMinutes, duration, money, plural, shortDate } from "@/lib/format";
import { dayColor } from "@/lib/geo";
import { Alert, Badge, Card, cx } from "./ui";

export const CATEGORY: Record<string, string> = {
  sight: "Sight",
  food: "Food",
  activity: "Activity",
  transport: "Transport",
  shopping: "Shopping",
  nightlife: "Nightlife",
  rest: "Rest",
};
const MODE: Record<string, string> = { flight: "Flight", train: "Train", bus: "Bus", car: "Car", ferry: "Ferry", other: "Travel" };

const ICON: Record<string, string> = {
  sight: "M3 21h18M5 18v-7M9.5 18v-7M14.5 18v-7M19 18v-7M12 3 3 8h18z",
  food: "M4 3v7a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V3M7 3v18M20 15V3a4 4 0 0 0-4 4v6a2 2 0 0 0 2 2h2zm0 0v6",
  activity: "M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z",
  transport: "M5 17h14M6 17V9l2-4h8l2 4v8M7 21v-4M17 21v-4M6 11h12",
  shopping: "M6 3 3 7v13a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V7l-3-4zM3 7h18M16 11a4 4 0 0 1-8 0",
  nightlife: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z",
  rest: "M2 4v16M2 8h17a3 3 0 0 1 3 3v9M2 16h20M6 8v8",
};

function Icon({ d, className = "size-4" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cx("shrink-0", className)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Map stop numbers per day: verified items with coordinates, numbered in order. Shared with the map. */
export function stopNumbers(day: Day): Map<string, number> {
  const out = new Map<string, number>();
  for (const it of day.items) if (it.verified && it.location) out.set(it.id, out.size + 1);
  return out;
}

/**
 * The whole plan as a visual guide: each day a coloured timeline of photo cards, synced with the globe.
 * Everything the globe shows is also here. Model text is rendered as plain text only (never HTML).
 */
export function ItineraryView({
  it,
  onShowDay,
  focus,
  onFocus,
}: {
  it: Itinerary;
  onShowDay?: (day: number) => void;
  focus?: string | null;
  onFocus?: (id: string) => void;
}) {
  const cur = it.currency;
  return (
    <div className="flex flex-col gap-12">
      <p className="max-w-[68ch] text-lg leading-relaxed text-ink-soft">{it.summary}</p>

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
        <Section title="Getting there" kicker="The journey">
          <Card className="relative flex flex-col gap-4 overflow-hidden p-6 sm:flex-row sm:items-center sm:justify-between">
            <div aria-hidden="true" className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-sky/10 blur-3xl" />
            <div className="flex items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sky/15 text-sky">
                <Icon d={ICON.transport} className="size-6" />
              </span>
              <div className="flex flex-col gap-1">
                <p className="font-semibold">
                  {MODE[it.getting_there.mode] ?? "Travel"} from {it.origin.name}
                  {it.getting_there.duration_hours != null && (
                    <span className="font-normal text-ink-soft"> · about {duration(Math.round(it.getting_there.duration_hours * 60))} each way</span>
                  )}
                </p>
                <p className="max-w-[60ch] text-ink-soft">{it.getting_there.summary}</p>
              </div>
            </div>
            <Cost amount={it.getting_there.est_cost_per_person} currency={cur} unit="per person, return" />
          </Card>
        </Section>
      )}

      <Section title="Day by day" kicker="Your route">
        <ol className="flex flex-col gap-14">
          {it.days.map((d) => (
            <DayBlock key={d.day} day={d} currency={cur} onShow={onShowDay} focus={focus} onFocus={onFocus} />
          ))}
        </ol>
      </Section>

      {it.lodging.length > 0 && (
        <Section title="Where to stay" kicker="Rest easy">
          <ul className="grid gap-4 md:grid-cols-2">
            {it.lodging.map((l) => (
              <li key={l.name} className="break-avoid reveal">
                <Card className="flex h-full flex-col gap-3 p-5 transition-colors hover:border-white/20">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-marigold/15 text-marigold">
                        <Icon d={ICON.rest} className="size-5" />
                      </span>
                      <div>
                        <p className="font-display text-xl leading-tight">{l.name}</p>
                        <p className="text-sm text-ink-soft">{l.area}</p>
                      </div>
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
            <Section title="Local wisdom" kicker="Tips">
              <ul className="flex flex-col gap-3">
                {it.tips.map((t, i) => (
                  <li key={i} className="reveal flex gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-marigold/15 text-sm font-semibold text-marigold">{i + 1}</span>
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {it.packing.length > 0 && (
            <Section title="Packing list" kicker="Bring along">
              <ul className="flex flex-wrap gap-2">
                {it.packing.map((p, i) => (
                  <li key={i} className="rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-sm">
                    {p}
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}

      {it.sources.length > 0 && (
        <Section title="Sources" kicker="Where this comes from">
          <ul className="flex flex-col gap-1.5 text-sm">
            {it.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline decoration-white/20 underline-offset-4 hover:decoration-ink">
                  {s.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-ink-faint">
            Place locations © OpenStreetMap contributors. Photos from the Wikipedia article about each place (linked on each photo). Weather from
            Open-Meteo. Plan text drafted by a language model; check opening hours and prices before you go.
          </p>
        </Section>
      )}
    </div>
  );
}

function Section({ title, kicker, children }: { title: string; kicker?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <div>
        {kicker && <p className="text-xs font-semibold tracking-[0.2em] text-marigold uppercase">{kicker}</p>}
        <h2 className="text-3xl sm:text-4xl">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function DayBlock({
  day,
  currency,
  onShow,
  focus,
  onFocus,
}: {
  day: Day;
  currency: string;
  onShow?: (d: number) => void;
  focus?: string | null;
  onFocus?: (id: string) => void;
}) {
  const stops = stopNumbers(day);
  const total = day.items.reduce((s, i) => s + i.est_cost_per_person, 0);
  const style = { "--day": dayColor(day.day) } as CSSProperties;
  return (
    <li id={`day-${day.day}`} className="scroll-mt-24" style={style}>
      <article aria-labelledby={`day-${day.day}-title`} className="flex flex-col gap-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <span aria-hidden="true" className="font-display text-7xl leading-[0.8] text-[var(--day)] [text-shadow:0_0_30px_color-mix(in_srgb,var(--day)_55%,transparent)]">
              {String(day.day).padStart(2, "0")}
            </span>
            <div>
              <h3 id={`day-${day.day}-title`} className="text-2xl leading-tight sm:text-3xl">
                <span className="sr-only">Day {day.day}: </span>
                {day.theme}
              </h3>
              <p className="mt-1 text-sm text-ink-soft">
                {shortDate(day.date)} · {day.area}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {day.weather && <WeatherChip w={day.weather} />}
            {onShow && stops.size > 0 && (
              <button
                type="button"
                onClick={() => onShow(day.day)}
                className="no-print flex h-9 cursor-pointer items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--day)_45%,transparent)] bg-[color-mix(in_srgb,var(--day)_10%,transparent)] px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-[color-mix(in_srgb,var(--day)_20%,transparent)]"
              >
                <span aria-hidden="true" className="size-2 rounded-full bg-[var(--day)] shadow-[0_0_8px_var(--day)]" />
                Show on globe<span className="sr-only">: day {day.day}</span>
              </button>
            )}
          </div>
        </header>

        <ol className="relative flex flex-col">
          <span
            aria-hidden="true"
            className="absolute top-4 bottom-4 left-[1.1rem] w-0.5 rounded-full bg-gradient-to-b from-[var(--day)] via-[color-mix(in_srgb,var(--day)_40%,transparent)] to-transparent sm:left-[5.6rem]"
          />
          {day.items.map((item, i) => {
            const n = stops.get(item.id);
            const on = focus === item.id;
            const last = i === day.items.length - 1;
            return (
              <li key={item.id} id={`stop-${item.id}`} className="break-avoid reveal relative scroll-mt-28">
                {item.getting_here && i > 0 && !/^0\s*min/i.test(item.getting_here) && (
                  <p className="mb-2 ml-12 flex items-center gap-2 text-xs font-medium text-ink-faint sm:ml-[7.5rem]">
                    <Icon d="M5 12h14M13 6l6 6-6 6" className="size-3.5 text-[var(--day)]" />
                    {item.getting_here}
                  </p>
                )}
                <div className={cx("grid grid-cols-[2.25rem_1fr] gap-x-3 sm:grid-cols-[4.5rem_2.25rem_1fr]", !last && "pb-5")}>
                  <div className="tabular hidden pt-3 text-right text-sm leading-tight font-semibold sm:block">
                    <span>{item.start_time}</span>
                    <span className="block font-normal text-ink-faint">{addMinutes(item.start_time, item.duration_minutes)}</span>
                  </div>
                  <div className="relative flex justify-center pt-2.5" aria-hidden="true">
                    <span
                      className={cx(
                        "relative z-10 grid size-9 place-items-center rounded-full text-sm font-bold transition-transform duration-300",
                        n
                          ? "border-2 border-[var(--day)] bg-paper text-ink shadow-[0_0_14px_color-mix(in_srgb,var(--day)_60%,transparent)]"
                          : "border-2 border-dashed border-white/25 bg-paper text-ink-faint",
                        on && "scale-115",
                      )}
                    >
                      {n ?? <Icon d={ICON[item.category] ?? ICON.activity} className="size-3.5" />}
                    </span>
                  </div>
                  <StopCard item={item} n={n} on={on} currency={currency} onFocus={onFocus} />
                </div>
              </li>
            );
          })}
        </ol>
        {total > 0 && (
          <p className="text-right text-sm text-ink-soft">
            Food and activities this day: <span className="tabular font-semibold text-ink">≈ {money(total, currency)}</span> per person
          </p>
        )}
      </article>
    </li>
  );
}

function StopCard({
  item,
  n,
  on,
  currency,
  onFocus,
}: {
  item: Day["items"][number];
  n?: number;
  on: boolean;
  currency: string;
  onFocus?: (id: string) => void;
}) {
  const focusable = !!(onFocus && n);
  return (
    <div
      className={cx(
        "group relative flex flex-col overflow-hidden rounded-[var(--radius-card)] border bg-card/70 shadow-lift backdrop-blur-xl transition-[border-color,box-shadow,transform] duration-300 sm:flex-row",
        on ? "border-[var(--day)] shadow-[0_0_0_1px_var(--day),0_20px_50px_-20px_var(--day)]" : "border-white/[0.08] hover:border-white/20",
        focusable && "hover:-translate-y-0.5 has-[button:focus-visible]:ring-2 has-[button:focus-visible]:ring-marigold",
      )}
    >
      {item.image && (
        <figure className="relative h-44 shrink-0 overflow-hidden sm:h-auto sm:w-52">
          {/* eslint-disable-next-line @next/next/no-img-element -- remote Wikipedia thumbnail; sized by its frame */}
          <img
            src={item.image.url}
            alt={item.place_name}
            loading="lazy"
            className="size-full object-cover transition-transform duration-700 ease-[var(--ease-out-expo)] group-hover:scale-105"
          />
          <figcaption className="absolute right-1.5 bottom-1.5 z-10">
            <a
              href={item.image.page_url}
              target="_blank"
              rel="noopener noreferrer"
              className="relative z-10 rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-white/85 backdrop-blur hover:text-white"
            >
              Wikipedia<span className="sr-only">: photo source for {item.place_name} (opens in a new tab)</span>
            </a>
          </figcaption>
        </figure>
      )}
      <div className="flex flex-1 flex-col gap-2 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <div className="flex flex-col gap-1">
            <p className="flex flex-wrap items-center gap-x-2 text-xs font-semibold tracking-wide text-[var(--day)] uppercase">
              <Icon d={ICON[item.category] ?? ICON.activity} className="size-3.5" />
              {CATEGORY[item.category] ?? item.category}
              <span className="tabular font-medium text-ink-faint normal-case sm:hidden">
                · {item.start_time}–{addMinutes(item.start_time, item.duration_minutes)}
              </span>
              <span className="font-medium text-ink-faint normal-case">· {duration(item.duration_minutes)}</span>
            </p>
            <h4 className="font-display text-xl leading-snug">
              {n && <span className="sr-only">Map stop {n}: </span>}
              {focusable ? (
                <button
                  type="button"
                  onClick={() => onFocus!(item.id)}
                  aria-pressed={on}
                  className="cursor-pointer text-left transition-colors after:absolute after:inset-0 hover:text-[var(--day)] focus-visible:outline-none"
                >
                  {item.title}
                  <span className="sr-only"> (show on globe)</span>
                </button>
              ) : (
                item.title
              )}
            </h4>
          </div>
          <Cost amount={item.est_cost_per_person} currency={currency} unit="per person" compact />
        </div>
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          <span>{item.place_name}</span>
          {!item.verified && <UnverifiedBadge place={item} />}
        </p>
        <p className="max-w-[62ch] leading-relaxed">{item.description}</p>
        {item.tip && (
          <p className="mt-1 flex gap-2.5 rounded-xl border border-marigold/20 bg-marigold/[0.07] px-3 py-2 text-sm">
            <Icon d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4.9 1.1.9 1.8V16h5.2v-.3c0-.7.3-1.4.9-1.8A6 6 0 0 0 12 3z" className="mt-0.5 size-4 text-marigold" />
            <span>
              <span className="font-semibold text-marigold">Insider tip: </span>
              {item.tip}
            </span>
          </p>
        )}
      </div>
    </div>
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
    <p className="flex flex-wrap items-center gap-x-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-sm">
      <span className="font-semibold">{w.summary}</span>
      {temp && <span className="tabular">{temp}</span>}
      {w.precip_mm != null && w.precip_mm > 0 && <span className="tabular text-sky">{Math.round(w.precip_mm)} mm rain</span>}
      <span className="text-ink-faint">{w.source === "forecast" ? "forecast" : "typical"}</span>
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
    return <span className={cx("rounded-full bg-leaf/12 px-2.5 py-0.5 text-sm font-semibold text-leaf", !compact && "self-start")}>Free</span>;
  return (
    <span className={cx("flex flex-col text-right", !compact && "self-start sm:items-end")}>
      <span className="tabular font-semibold">≈ {money(amount, currency)}</span>
      <span className="text-xs text-ink-faint">{unit}</span>
    </span>
  );
}

const PARTS = [
  ["transport", "Getting there and around", "#5ec8ff"],
  ["lodging", "Stays", "#b18cff"],
  ["food", "Food", "#ffb547"],
  ["activities", "Activities", "#ff7ab6"],
  ["other", "Other", "#8f99b3"],
] as const;

export function BudgetPanel({ it }: { it: Itinerary }) {
  const b = it.budget;
  const diff = Math.abs(b.total_budget - b.estimated_total);
  const sum = Math.max(
    PARTS.reduce((s, [k]) => s + b.breakdown[k], 0),
    1,
  );
  const used = Math.min(100, (b.estimated_total / Math.max(b.total_budget, 1)) * 100);
  const figures: [string, number][] = [
    ["Estimated total", b.estimated_total],
    ["Your budget", b.total_budget],
    ["Per person", b.per_person],
  ];
  return (
    <section aria-labelledby="budget-title" className="break-avoid">
      <Card className="relative flex flex-col gap-6 overflow-hidden p-6">
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 -left-10 size-64 rounded-full bg-marigold/10 blur-3xl" />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-marigold uppercase">Money</p>
            <h2 id="budget-title" className="text-3xl sm:text-4xl">
              Budget
            </h2>
          </div>
          <Badge tone={b.status === "under" ? "success" : "danger"} className="text-sm">
            {b.status === "under" ? `${money(diff, b.currency)} under budget` : `${money(diff, b.currency)} over budget`}
          </Badge>
        </div>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {figures.map(([label, v]) => (
            <div key={label}>
              <dt className="text-sm text-ink-soft">{label}</dt>
              <dd className="tabular font-display text-3xl">{money(v, b.currency)}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col gap-2" aria-hidden="true">
          <div className="flex h-3 overflow-hidden rounded-full bg-white/[0.06]">
            {PARTS.map(([k, , color]) => (
              <span key={k} style={{ width: `${(b.breakdown[k] / sum) * used}%`, background: color }} className="h-full" />
            ))}
          </div>
          <p className="text-xs text-ink-faint">The bar is the estimate as a share of your budget.</p>
        </div>
        <table className="w-full text-sm">
          <caption className="sr-only">Estimated cost by category</caption>
          <tbody>
            {PARTS.map(([k, label, color]) => (
              <tr key={k} className="border-t border-white/[0.06]">
                <th scope="row" className="py-2.5 pr-3 text-left font-medium">
                  <span className="flex items-center gap-2.5">
                    <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: color }} />
                    {label}
                  </span>
                </th>
                <td className="tabular py-2.5 text-right font-semibold">{money(b.breakdown[k], b.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm text-ink-faint">
          All costs are estimates, not quotes, added up by code from the plan for {plural(it.travelers, "traveller")}: travel, stays (per night for
          the group), food and activities (per person).
        </p>
      </Card>
    </section>
  );
}
