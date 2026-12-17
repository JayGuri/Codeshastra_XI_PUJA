"use client";

// Design-system primitives. Every page builds from these so spacing, focus and states stay consistent.
import Link from "next/link";
import { useId, type ComponentProps, type ReactNode } from "react";

export const cx = (...c: (string | false | null | undefined)[]) =>
  c.filter(Boolean).join(" ");

const variants = {
  primary:
    "border border-vermilion bg-vermilion text-white shadow-glow hover:bg-vermilion-deep hover:-translate-y-px active:translate-y-0",
  accent:
    "border border-sky bg-sky text-white hover:brightness-110 hover:-translate-y-px active:translate-y-0",
  secondary: "border border-rule bg-card text-ink hover:border-ink/30",
  ghost:
    "border border-transparent bg-transparent text-ink hover:bg-ink/[0.06]",
  danger: "border border-crimson bg-crimson text-white hover:brightness-110",
} as const;
const sizes = {
  sm: "h-9 px-3 text-sm gap-1.5",
  md: "h-11 px-5 text-[0.95rem] gap-2",
  lg: "h-13 px-7 text-base gap-2",
} as const;

type ButtonStyle = {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};
const buttonClass = (
  { variant = "primary", size = "md" }: ButtonStyle,
  extra?: string,
) =>
  cx(
    "inline-flex items-center justify-center rounded-[var(--radius-control)] font-semibold whitespace-nowrap",
    "cursor-pointer transition-[transform,filter,background-color,border-color] duration-200 ease-[var(--ease-out-expo)]",
    "disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:translate-y-0 select-none",
    variants[variant],
    sizes[size],
    extra,
  );

export function Button({
  variant,
  size,
  loading,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ComponentProps<"button"> & ButtonStyle & { loading?: boolean }) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size }, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  className,
  ...rest
}: ComponentProps<typeof Link> & ButtonStyle) {
  return (
    <Link className={buttonClass({ variant, size }, className)} {...rest} />
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      className={cx("size-4 animate-spin", className)}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="3"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

// ── Form fields: label above, hint or error below, wired with aria-describedby ────────────────

type FieldProps = {
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
};

function useField(id: string | undefined, error?: string, hint?: ReactNode) {
  const auto = useId();
  const fid = id ?? auto;
  const describedBy = error ? `${fid}-error` : hint ? `${fid}-hint` : undefined;
  return { fid, describedBy };
}

export function FieldShell({
  id,
  label,
  error,
  hint,
  optional,
  children,
  className,
}: FieldProps & { id: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
        {optional && (
          <span className="font-normal text-ink-faint"> (optional)</span>
        )}
      </label>
      {children}
      <FieldMessage id={id} error={error} hint={hint} />
    </div>
  );
}

export function FieldMessage({
  id,
  error,
  hint,
}: {
  id: string;
  error?: string;
  hint?: ReactNode;
}) {
  if (error)
    return (
      <p
        id={`${id}-error`}
        className="flex items-start gap-1.5 text-sm text-crimson"
      >
        <ErrorIcon />
        <span>{error}</span>
      </p>
    );
  if (hint)
    return (
      <p id={`${id}-hint`} className="text-sm text-ink-faint">
        {hint}
      </p>
    );
  return null;
}

const control = (error?: string) =>
  cx(
    "w-full rounded-[var(--radius-control)] border bg-card px-3.5 text-ink shadow-[0_1px_2px_rgb(60_45_25/0.05)] placeholder:text-ink-faint/70",
    "transition-[border-color,box-shadow] duration-150 focus:border-vermilion focus:shadow-[0_0_0_3px_rgb(194_83_47/0.15)] focus-visible:outline-none",
    error ? "border-crimson" : "border-rule hover:border-ink/30",
  );

export function Input({
  label,
  error,
  hint,
  optional,
  id,
  className,
  ...rest
}: FieldProps & ComponentProps<"input">) {
  const { fid, describedBy } = useField(id, error, hint);
  return (
    <FieldShell
      id={fid}
      label={label}
      error={error}
      hint={hint}
      optional={optional}
      className={className}
    >
      <input
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cx(control(error), "h-11")}
        {...rest}
      />
    </FieldShell>
  );
}

export function Textarea({
  label,
  error,
  hint,
  optional,
  id,
  className,
  ...rest
}: FieldProps & ComponentProps<"textarea">) {
  const { fid, describedBy } = useField(id, error, hint);
  return (
    <FieldShell
      id={fid}
      label={label}
      error={error}
      hint={hint}
      optional={optional}
      className={className}
    >
      <textarea
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cx(control(error), "min-h-24 py-2 leading-relaxed")}
        {...rest}
      />
    </FieldShell>
  );
}

export function Select({
  label,
  error,
  hint,
  optional,
  id,
  className,
  children,
  ...rest
}: FieldProps & ComponentProps<"select">) {
  const { fid, describedBy } = useField(id, error, hint);
  return (
    <FieldShell
      id={fid}
      label={label}
      error={error}
      hint={hint}
      optional={optional}
      className={className}
    >
      <select
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cx(
          control(error),
          "h-11 appearance-none bg-[length:12px] bg-[right_0.85rem_center] bg-no-repeat pr-9",
        )}
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%23b4bdd3' stroke-width='1.6'/%3E%3C/svg%3E\")",
        }}
        {...rest}
      >
        {children}
      </select>
    </FieldShell>
  );
}

// ── Display ───────────────────────────────────────────────────────────────────────────────────

const tones = {
  neutral: "bg-ink/[0.06] text-ink-soft border-ink/10",
  ink: "bg-ink text-paper border-ink",
  accent: "bg-vermilion/10 text-vermilion-deep border-vermilion/30",
  marigold: "bg-marigold-soft text-marigold border-marigold/40",
  success: "bg-leaf-soft text-leaf border-leaf/30",
  danger: "bg-crimson-soft text-crimson border-crimson/30",
} as const;

export function Badge({
  tone = "neutral",
  className,
  ...rest
}: ComponentProps<"span"> & { tone?: keyof typeof tones }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        tones[tone],
        className,
      )}
      {...rest}
    />
  );
}

export function Card({ className, ...rest }: ComponentProps<"div">) {
  return (
    <div
      className={cx(
        "rounded-[var(--radius-card)] border border-ink/[0.08] bg-card shadow-lift",
        className,
      )}
      {...rest}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx("animate-pulse rounded-md bg-ink/[0.06]", className)}
    />
  );
}

/** Page-level loading placeholder; announces itself once to screen readers. */
export function LoadingBlock({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col gap-3 py-6">
      <span className="sr-only">{label}…</span>
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

export function Alert({
  tone = "danger",
  title,
  children,
  action,
  className,
}: {
  tone?: "danger" | "notice" | "success";
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const styles = {
    danger: "border-crimson/40 bg-crimson-soft/60 text-ink",
    notice: "border-marigold/70 bg-marigold-soft/60 text-ink",
    success: "border-leaf/40 bg-leaf-soft/70 text-ink",
  }[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cx(
        "flex flex-col gap-3 rounded-[var(--radius-card)] border p-4 sm:flex-row sm:items-start",
        styles,
        className,
      )}
    >
      <div className="flex flex-1 gap-2.5">
        {tone === "danger" ? (
          <ErrorIcon className="mt-0.5 size-5 text-crimson" />
        ) : (
          <InfoIcon className="mt-0.5 size-5" />
        )}
        <div className="flex flex-col gap-1">
          {title && <p className="font-semibold">{title}</p>}
          {children && <div className="text-sm text-ink-soft">{children}</div>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** Error state for a failed query, with a retry button. */
export function ErrorState({
  error,
  onRetry,
  title = "This didn't load",
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <Alert
      title={title}
      action={
        onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Try again
          </Button>
        )
      }
    >
      {error instanceof Error ? error.message : "Something went wrong."}
    </Alert>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="graticule flex flex-col items-start gap-3 rounded-[var(--radius-card)] border border-dashed border-ink/15 p-8 sm:items-center sm:text-center">
      <Postmark className="size-14 text-vermilion" />
      <h2 className="text-2xl">{title}</h2>
      {children && <div className="max-w-md text-ink-soft">{children}</div>}
      {action}
    </div>
  );
}

// ── Marks and icons (inline SVG, decorative unless labelled) ──────────────────────────────────

/** Circular postmark with wavy cancellation lines: the brand's stamp motif. */
export function Postmark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
    >
      <circle cx="24" cy="32" r="18" strokeWidth="2.5" />
      <circle
        cx="24"
        cy="32"
        r="13"
        strokeWidth="1.2"
        strokeDasharray="2 2.5"
      />
      <path d="M8 32h32M24 16v32" strokeWidth="1" opacity=".5" />
      <path
        d="M40 22c4 -3 8 3 12 0s8 3 10 0M40 32c4 -3 8 3 12 0s8 3 10 0M40 42c4 -3 8 3 12 0s8 3 10 0"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ErrorIcon({
  className = "mt-0.5 size-4 shrink-0",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={cx("shrink-0", className)}
      aria-hidden="true"
      fill="currentColor"
    >
      <path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm-.9 4.2h1.8l-.2 6h-1.4l-.2-6Zm.9 9.3a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2Z" />
    </svg>
  );
}

export function InfoIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={cx("shrink-0", className)}
      aria-hidden="true"
      fill="currentColor"
    >
      <path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm0 3.6a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Zm1.2 9.6H8.8v-1.4h.5V10h-.5V8.6h2v4.7h.4v1.4Z" />
    </svg>
  );
}

export function CheckIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={cx("shrink-0", className)}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
    >
      <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PageHeader({
  title,
  children,
  actions,
}: {
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 border-b border-rule pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex max-w-2xl flex-col gap-2">
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        {children && <div className="text-lg text-ink-soft">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A card's photo band: the destination's Wikipedia photo, or a calm placeholder with its initial. */
export function PhotoBand({
  src,
  place,
  className,
}: {
  src?: string | null;
  place: string;
  className?: string;
}) {
  return (
    <div className={cx("relative overflow-hidden bg-paper-deep", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote Wikipedia thumbnail, sized by the band
        <img
          src={src}
          alt=""
          loading="lazy"
          className="size-full object-cover transition-transform duration-700 ease-[var(--ease-out-expo)] group-hover:scale-105"
        />
      ) : (
        <div
          aria-hidden="true"
          className="graticule grid size-full place-items-center"
        >
          <span className="font-display text-5xl text-ink-faint/50">
            {place.trim().charAt(0).toUpperCase()}
          </span>
        </div>
      )}
    </div>
  );
}
