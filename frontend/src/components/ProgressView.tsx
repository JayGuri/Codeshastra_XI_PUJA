"use client";

import type { Progress } from "@/lib/api";
import { CheckIcon, cx, Spinner } from "./ui";

export const STAGES = [
  ["queued", "Waiting to start"],
  ["locating", "Finding the places on the map"],
  ["researching", "Reading the guide and weather"],
  ["outlining", "Outlining the trip"],
  ["planning_days", "Planning each day"],
  ["verifying", "Checking every place"],
  ["finalizing", "Adding up the budget"],
] as const;

/** Live generation progress: the backend's real stage, message and day count, nothing invented. */
export function ProgressView({ progress }: { progress: Progress }) {
  const current = progress.stage === "done" ? STAGES.length : STAGES.findIndex(([s]) => s === progress.stage);
  const pct = progress.total_days ? Math.round((progress.completed_days / progress.total_days) * 100) : 0;
  return (
    <div className="flex flex-col gap-6">
      <p aria-live="polite" className="text-lg">
        {progress.message}
      </p>
      <ol className="flex flex-col">
        {STAGES.map(([stage, label], i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={stage} className="relative flex gap-4 pb-5 last:pb-0" aria-current={active ? "step" : undefined}>
              {i < STAGES.length - 1 && (
                <span aria-hidden="true" className={cx("absolute top-8 bottom-0 left-[15px] border-l-2", done ? "border-ink" : "border-dashed border-ink/25")} />
              )}
              <span
                aria-hidden="true"
                className={cx(
                  "relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2",
                  done && "border-ink bg-ink text-paper",
                  active && "border-vermilion bg-card text-vermilion",
                  !done && !active && "border-dashed border-ink/30 bg-paper",
                )}
              >
                {done ? <CheckIcon className="size-4" /> : active ? <Spinner className="size-4" /> : null}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
                <p className={cx("font-semibold", !done && !active && "text-ink-faint")}>
                  {label}
                  <span className="sr-only">{done ? " (done)" : active ? " (in progress)" : " (waiting)"}</span>
                </p>
                {stage === "planning_days" && progress.total_days > 0 && (done || active) && (
                  <div className="flex items-center gap-3">
                    <div
                      role="progressbar"
                      aria-label="Days planned"
                      aria-valuemin={0}
                      aria-valuemax={progress.total_days}
                      aria-valuenow={progress.completed_days}
                      aria-valuetext={`${progress.completed_days} of ${progress.total_days} days`}
                      className="h-2 max-w-64 flex-1 rounded-full bg-paper-deep"
                    >
                      <div className="h-2 rounded-full bg-vermilion transition-[width] duration-500" style={{ width: `${done ? 100 : pct}%` }} />
                    </div>
                    <span className="tabular text-sm text-ink-soft">
                      {done ? progress.total_days : progress.completed_days} of {progress.total_days} days
                    </span>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
