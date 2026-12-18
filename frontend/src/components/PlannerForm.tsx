"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, type Meta, type TripRequest } from "@/lib/api";
import { addDays, dateRange, isoDate, money, plural, tripDays } from "@/lib/format";
import { DEFAULT_CURRENCIES, DEFAULT_INTERESTS, DEFAULT_LIMITS, emptyForm, NOTES_MAX, STEPS, stepErrors, toRequest, validatePlan, type Errors, type PlanForm } from "@/lib/validate";
import { Alert, Button, CheckIcon, cx, FieldMessage, Input, Select, Textarea } from "./ui";

const GROUPS = [
  { value: "solo", label: "Solo", body: "Just you" },
  { value: "couple", label: "Couple", body: "Two of you" },
  { value: "family", label: "Family", body: "Kids or elders along" },
  { value: "friends", label: "Friends", body: "A group of friends" },
] as const;
const TIERS = [
  { value: "budget", label: "Budget", body: "Hostels, street food, public transport" },
  { value: "comfort", label: "Comfort", body: "Mid-range hotels, a few taxis" },
  { value: "luxury", label: "Luxury", body: "Top hotels, private transfers" },
] as const;
const PACES = [
  { value: "relaxed", label: "Relaxed", body: "Two or three things a day" },
  { value: "balanced", label: "Balanced", body: "A full day with breaks" },
  { value: "packed", label: "Packed", body: "See as much as possible" },
] as const;
/** One tap adds a common requirement; the planner treats the whole box as rules. */
const QUICK: [label: string, text: string][] = [
  ["All guys", "The group is all guys"],
  ["All girls", "The group is all girls"],
  ["Mixed group", "The group is mixed men and women"],
  ["Everyone 21+", "Everyone is 21 or older"],
  ["With kids", "We are travelling with kids"],
  ["Veg + non-veg", "Mixed veg and non-veg group: every food stop must have good options for both"],
  ["Vegetarian only", "Vegetarian food only"],
  ["No alcohol", "No alcohol or bars"],
  ["Few museums", "Not into museums, but fine with one in free time"],
  ["Nightlife first", "Nightlife and clubs are a priority"],
  ["Late starts", "Slow mornings and late nights"],
  ["Step-free", "Wheelchair-friendly, step-free places only"],
]
const LAST = STEPS.length - 1;

type Props = {
  meta?: Meta;
  submitting: boolean;
  /** The last failed submission; field errors (422) are shown on their fields. */
  serverError?: Error | null;
  /** Also receives the raw form, so the page can keep it as a draft (e.g. across signing in). */
  onSubmit: (req: TripRequest, form: PlanForm) => void;
  /** A saved draft to start from. */
  initial?: PlanForm;
  /** Called when the From or To field loses focus, so the page can preview the route. */
  onPlaceCommit?: (field: "origin" | "destination", value: string) => void;
  today?: string;
};

export function PlannerForm({ meta, submitting, serverError, onSubmit, onPlaceCommit, initial, today = isoDate(new Date()) }: Props) {
  const limits = meta?.limits ?? DEFAULT_LIMITS;
  const [f, setF] = useState<PlanForm>(() => initial ?? emptyForm());
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Errors>({});
  const [shownServer, setShownServer] = useState(serverError);
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Server-side field errors (422) jump back to the first step that has one.
  if (serverError !== shownServer) {
    setShownServer(serverError);
    if (serverError instanceof ApiError) {
      const fields = Object.fromEntries(
        Object.entries(serverError.fields).map(([k, v]) => [k.split(".")[0], v]),
      ) as Errors;
      setErrors(fields);
      const s = STEPS.findIndex((st) => st.fields.some((k) => (fields as Record<string, string>)[k]));
      if (s >= 0) setStep(s);
    }
  }

  const set = <K extends keyof PlanForm>(k: K, v: PlanForm[K]) => {
    setF((prev) => ({ ...prev, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const goTo = (n: number) => {
    setStep(n);
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  function next(e: FormEvent) {
    e.preventDefault();
    const all = validatePlan(f, today, limits);
    if (step < LAST) {
      const errs = stepErrors(step, all);
      setErrors(errs);
      if (Object.keys(errs).length) {
        focusFirstError(errs);
        return;
      }
      goTo(step + 1);
      return;
    }
    setErrors(all);
    const bad = STEPS.findIndex((s) => s.fields.some((k) => all[k]));
    if (bad >= 0) {
      goTo(bad);
      return;
    }
    onSubmit(toRequest(f), f);
  }

  function focusFirstError(errs: Errors) {
    const first = STEPS[step].fields.find((k) => errs[k]);
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus());
  }

  const days = /^\d{4}-\d{2}-\d{2}$/.test(f.start_date) && f.end_date >= f.start_date ? tripDays(f.start_date, f.end_date) : 0;
  const budget = Number(f.budget.replace(/,/g, ""));
  const people = Number(f.travelers) || 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[13rem_1fr] lg:gap-8">
      <div className="flex flex-col gap-2 lg:hidden" aria-hidden="true">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-semibold text-ink">
            Step {step + 1} of {STEPS.length}
          </span>
          {step < LAST && <span className="text-ink-faint">Next: {STEPS[step + 1].title}</span>}
        </div>
        <div className="flex gap-1.5">
          {STEPS.map((s, i) => (
            <span key={s.title} className={cx("h-1.5 flex-1 rounded-full transition-colors duration-300", i <= step ? "bg-vermilion" : "bg-ink/10")} />
          ))}
        </div>
      </div>
      <nav aria-label="Planner steps" className="hidden lg:block">
        <ol className="flex flex-col">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                onClick={() => i < step && goTo(i)}
                disabled={i > step}
                aria-current={i === step ? "step" : undefined}
                className={cx(
                  "flex w-full items-center gap-3 rounded-md py-2 pr-3 text-left text-sm font-semibold",
                  i === step ? "text-ink" : i < step ? "cursor-pointer text-ink-soft hover:text-ink" : "text-ink-faint",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cx(
                    "grid size-8 shrink-0 place-items-center rounded-full border font-display text-base transition-colors duration-300",
                    i === step && "border-vermilion bg-vermilion text-white",
                    i < step && "border-ink bg-ink text-paper",
                    i > step && "border-dashed border-ink/40",
                  )}
                >
                  {i < step ? <CheckIcon className="size-4" /> : i + 1}
                </span>
                <span>
                  {s.title}
                  {i < step && <span className="sr-only"> (done)</span>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <form ref={formRef} noValidate onSubmit={next} className="flex max-w-2xl flex-col gap-6">
        <h2 ref={headingRef} tabIndex={-1} className="text-3xl outline-none">
          <span className="sr-only">
            Step {step + 1} of {STEPS.length}:{" "}
          </span>
          {STEPS[step].title}
        </h2>

        {step === 0 && (
          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="sr-only">Where and when</legend>
            <Input label="From" name="origin" value={f.origin} onChange={(e) => set("origin", e.target.value)} onBlur={(e) => onPlaceCommit?.("origin", e.target.value)} error={errors.origin} placeholder="e.g. Mumbai" autoComplete="off" maxLength={120} />
            <Input label="To" name="destination" value={f.destination} onChange={(e) => set("destination", e.target.value)} onBlur={(e) => onPlaceCommit?.("destination", e.target.value)} error={errors.destination} placeholder="e.g. Jaipur" autoComplete="off" maxLength={120} />
            <Input
              label="Start date"
              name="start_date"
              type="date"
              min={today}
              max={addDays(today, limits.max_days_ahead)}
              value={f.start_date}
              onChange={(e) => set("start_date", e.target.value)}
              error={errors.start_date}
            />
            <Input
              label="End date"
              name="end_date"
              type="date"
              min={f.start_date || today}
              max={f.start_date ? addDays(f.start_date, limits.max_trip_days - 1) : undefined}
              value={f.end_date}
              onChange={(e) => set("end_date", e.target.value)}
              error={errors.end_date}
              hint={days ? `${plural(days, "day")}. Up to ${limits.max_trip_days}.` : `Trips can be 1 to ${limits.max_trip_days} days.`}
            />
          </fieldset>
        )}

        {step === 1 && (
          <>
            <Choice
              legend="Who's travelling?"
              name="group_type"
              options={GROUPS}
              value={f.group_type}
              error={errors.group_type}
              onChange={(v) => {
                set("group_type", v);
                if (v === "solo") set("travelers", "1");
                if (v === "couple") set("travelers", "2");
              }}
            />
            <Input
              label="Number of travellers"
              name="travelers"
              type="number"
              inputMode="numeric"
              min={1}
              max={limits.max_travelers}
              value={f.travelers}
              onChange={(e) => set("travelers", e.target.value)}
              error={errors.travelers}
              hint={`Including you. Up to ${limits.max_travelers}.`}
              className="max-w-48"
            />
          </>
        )}

        {step === 2 && (
          <>
            <Choice legend="Travel style" name="budget_tier" options={TIERS} value={f.budget_tier} error={errors.budget_tier} onChange={(v) => set("budget_tier", v)} />
            <div className="grid gap-5 sm:grid-cols-[1fr_9rem]">
              <Input
                label="Total budget for the whole group"
                name="budget"
                inputMode="decimal"
                value={f.budget}
                onChange={(e) => set("budget", e.target.value)}
                error={errors.budget}
                placeholder="e.g. 40000"
                hint={
                  budget > 0 && days && people
                    ? `About ${money(budget / people / days, f.currency)} per person per day, including travel and stays.`
                    : "Including getting there, stays, food and activities."
                }
              />
              <Select label="Currency" name="currency" value={f.currency} onChange={(e) => set("currency", e.target.value)} error={errors.currency}>
                {(meta?.currencies.length ? meta.currencies : DEFAULT_CURRENCIES).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <Choice legend="Pace" name="pace" options={PACES} value={f.pace} onChange={(v) => set("pace", v)} />
          </>
        )}

        {step === 3 && <Interests options={meta?.interests?.length ? meta.interests : DEFAULT_INTERESTS} value={f.interests} onChange={(v) => set("interests", v)} error={errors.interests} />}

        {step === 4 && <Requirements value={f.notes} onChange={(v) => set("notes", v)} error={errors.notes} />}

        {step === LAST && <Review f={f} days={days} onEdit={goTo} />}

        {step === LAST && serverError && (
          <Alert title="The plan wasn't started">
            {serverError.message}
            {serverError instanceof ApiError && Object.values(serverError.fields).length > 0 && `: ${Object.values(serverError.fields).join(" ")}`}
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-5 max-sm:[&>button]:flex-1">
          {step > 0 && (
            <Button variant="secondary" onClick={() => goTo(step - 1)}>
              Back
            </Button>
          )}
          <Button type="submit" variant={step === LAST ? "accent" : "primary"} loading={submitting} disabled={step === LAST && meta?.llm_configured === false}>
            {step === LAST ? "Create my plan" : "Continue"}
          </Button>
          {step === LAST && meta?.llm_configured === false && <p className="text-sm text-ink-soft">Plan generation isn&apos;t set up on this server yet.</p>}
        </div>
      </form>
    </div>
  );
}

function Choice<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  error,
}: {
  legend: string;
  name: string;
  options: readonly { value: T; label: string; body: string }[];
  value: T | "";
  onChange: (v: T) => void;
  error?: string;
}) {
  const errId = `${name}-error`;
  return (
    <fieldset aria-describedby={error ? errId : undefined} className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className={cx("grid gap-2", options.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "sm:grid-cols-3")}>
        {options.map((o) => (
          <label
            key={o.value}
            className={cx(
              "relative flex cursor-pointer flex-col gap-0.5 rounded-[var(--radius-control)] border bg-card p-3 transition-colors duration-150",
              "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-vermilion",
              value === o.value ? "border-marigold bg-marigold/10 shadow-[inset_0_0_0_1px_var(--color-marigold)]" : error ? "border-crimson" : "border-ink/25 hover:border-ink/60",
            )}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            <span className="flex items-center justify-between font-semibold">
              {o.label}
              {value === o.value && <CheckIcon className="size-4 text-vermilion" />}
            </span>
            <span className="text-sm text-ink-soft">{o.body}</span>
          </label>
        ))}
      </div>
      <FieldMessage id={name} error={error} />
    </fieldset>
  );
}

function Interests({ options, value, onChange, error }: { options: string[]; value: string[]; onChange: (v: string[]) => void; error?: string }) {
  const [custom, setCustom] = useState("");
  const [customError, setCustomError] = useState("");
  const full = value.length >= 8;
  const toggle = (i: string) => onChange(value.includes(i) ? value.filter((x) => x !== i) : [...value, i]);
  const extras = value.filter((v) => !options.includes(v));

  function add() {
    const t = custom.trim();
    if (t.length < 2 || t.length > 40) return setCustomError("An interest must be 2 to 40 characters.");
    if (value.some((v) => v.toLowerCase() === t.toLowerCase())) return setCustomError("You've already added that.");
    if (full) return setCustomError("You can pick up to 8 interests.");
    onChange([...value, t]);
    setCustom("");
    setCustomError("");
  }

  return (
    <fieldset aria-describedby={error ? "interests-error" : "interests-hint"} className="flex flex-col gap-3">
      <legend className="mb-1 text-sm font-semibold">What do you enjoy?</legend>
      <div className="flex flex-wrap gap-2">
        {[...options, ...extras].map((i) => {
          const on = value.includes(i);
          return (
            <label
              key={i}
              className={cx(
                "flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors duration-150",
                "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-vermilion",
                on ? "border-ink bg-ink text-paper" : "border-ink/25 bg-card hover:border-ink/60",
                !on && full && "cursor-not-allowed opacity-50",
              )}
            >
              <input type="checkbox" name="interests" className="sr-only" checked={on} disabled={!on && full} onChange={() => toggle(i)} />
              {on && <CheckIcon className="size-3.5" />}
              {i}
            </label>
          );
        })}
      </div>
      <FieldMessage id="interests" error={error} hint={`${value.length} of 8 chosen.`} />
      <div className="flex items-end gap-2">
        <Input
          label="Add your own"
          optional
          value={custom}
          maxLength={40}
          onChange={(e) => {
            setCustom(e.target.value);
            setCustomError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          error={customError}
          placeholder="e.g. stepwells"
          className="flex-1"
        />
        <Button variant="secondary" onClick={add} className={customError ? "mb-7" : undefined} disabled={full}>
          Add
        </Button>
      </div>
    </fieldset>
  );
}

function Requirements({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const add = (q: string) => {
    if (value.toLowerCase().includes(q.toLowerCase())) return;
    const t = value.trimEnd();
    onChange((t ? `${t}${/[.!?]$/.test(t) ? "" : "."} ` : "") + `${q}.`);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[var(--radius-card)] border border-marigold/40 bg-marigold-soft/60 p-4 text-sm text-ink-soft">
        <p className="font-semibold text-ink">The planner follows these as rules, not suggestions.</p>
        <p className="mt-1">
          Say who is going, ages, diets, what to skip and what matters most. Every day, activity and meal is checked against it.
        </p>
      </div>
      <Textarea
        label="Describe your group and what the plan must respect"
        optional
        name="notes"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        error={error}
        hint={`${NOTES_MAX - value.length} characters left.`}
        maxLength={NOTES_MAX}
        rows={7}
        placeholder="e.g. A beach trip for 6 guys aged 21+. We want nightlife and clubs along with beaches and nature. Not too much into museums, but happy to see one in free time. The group is mixed veg and non-veg, so every food stop should have good options for both."
      />
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold">Quick add</p>
        <div className="flex flex-wrap gap-2">
          {QUICK.map(([label, q]) => {
            const on = value.toLowerCase().includes(q.toLowerCase());
            return (
              <button
                key={label}
                type="button"
                title={q}
                aria-pressed={on}
                onClick={() => add(q)}
                disabled={on}
                className={cx(
                  "min-h-10 rounded-full border px-3.5 py-1.5 text-left text-sm font-medium transition-colors duration-150",
                  on ? "border-ink bg-ink text-paper" : "border-ink/20 bg-card hover:border-ink/60 active:scale-[0.98]",
                )}
              >
                {on ? <CheckIcon className="mr-1 inline size-3.5 align-[-2px]" /> : "+ "}
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Review({ f, days, onEdit }: { f: PlanForm; days: number; onEdit: (step: number) => void }) {
  const row = (label: string, value: ReactNode, step: number) => (
    <div className="flex flex-col gap-1 border-b border-rule py-3 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="w-40 shrink-0 text-sm font-semibold text-ink-soft">{label}</dt>
      <dd className="flex-1">{value}</dd>
      <dd>
        <button type="button" onClick={() => onEdit(step)} className="text-sm font-semibold underline underline-offset-4 hover:text-vermilion-deep">
          Edit<span className="sr-only"> {label.toLowerCase()}</span>
        </button>
      </dd>
    </div>
  );
  const budget = Number(f.budget.replace(/,/g, ""));
  return (
    <dl className="border-t border-rule">
      {row("Route", `${f.origin.trim()} to ${f.destination.trim()}`, 0)}
      {row("Dates", f.start_date && f.end_date ? `${dateRange(f.start_date, f.end_date)} (${plural(days, "day")})` : "—", 0)}
      {row("Travellers", `${plural(Number(f.travelers), "person", "people")}, ${f.group_type}`, 1)}
      {row("Budget", <span className="tabular">{Number.isFinite(budget) ? money(budget, f.currency) : "—"} total, {f.budget_tier} style</span>, 2)}
      {row("Pace", f.pace, 2)}
      {row("Interests", f.interests.join(", ") || "—", 3)}
      {row("Requirements", f.notes.trim() ? <span className="whitespace-pre-line">{f.notes.trim()}</span> : "None", 4)}
    </dl>
  );
}
