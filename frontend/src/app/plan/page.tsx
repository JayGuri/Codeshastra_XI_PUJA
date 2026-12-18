"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { PlannerForm } from "@/components/PlannerForm";
import { RoutePreview } from "@/components/RoutePreview";
import { Alert, Button, PageHeader } from "@/components/ui";
import { api, ApiError, type TripOut, type TripRequest } from "@/lib/api";
import { useMe, useMediaQuery, useMeta } from "@/lib/hooks";
import type { PlanForm } from "@/lib/validate";

const DRAFT = "safarnama:plan-draft";

function readDraft(): string | null {
  try {
    return sessionStorage.getItem(DRAFT);
  } catch {
    return null;
  }
}

function parseDraft(raw: string | null): PlanForm | undefined {
  try {
    return raw ? (JSON.parse(raw) as PlanForm) : undefined;
  } catch {
    return undefined;
  }
}

const noSubscribe = () => () => {};

function saveDraft(form: PlanForm | null) {
  try {
    if (form) sessionStorage.setItem(DRAFT, JSON.stringify(form));
    else sessionStorage.removeItem(DRAFT);
  } catch {
    /* private mode: the draft just isn't kept */
  }
}

/** The form renders at once: sign-in and trip options load in the background, and sign-in is only
 *  needed when the plan is created (the draft survives the trip to the sign-in page). */
export default function PlanPage() {
  const meta = useMeta();
  const me = useMe();
  const router = useRouter();
  const qc = useQueryClient();
  // The globe preview sits beside the form only on large screens; smaller ones never load the 3D engine.
  const wide = useMediaQuery("(min-width: 1024px)");
  // Server render has no draft; the browser's is applied right after hydration (form remounts via key).
  const rawDraft = useSyncExternalStore(noSubscribe, readDraft, () => null);
  const initial = useMemo(() => parseDraft(rawDraft), [rawDraft]);
  const [names, setNames] = useState({ origin: "", destination: "" });

  const toSignIn = (form: PlanForm) => {
    saveDraft(form);
    router.push(`/signin?next=${encodeURIComponent("/plan")}`);
  };

  const create = useMutation({
    mutationFn: ({ req }: { req: TripRequest; form: PlanForm }) => api<TripOut>("/trips", { method: "POST", body: req }),
    onSuccess: (trip) => {
      saveDraft(null);
      qc.setQueryData(["trip", trip.id], trip);
      qc.invalidateQueries({ queryKey: ["trips"] });
      router.push(`/trips/${trip.id}`);
    },
    onError: (e, { form }) => {
      if (e instanceof ApiError && e.status === 401) {
        qc.setQueryData(["me"], null);
        toSignIn(form);
      }
    },
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="flex flex-col gap-6 sm:gap-8">
          <PageHeader title="Plan a trip">Six short steps. Change anything before the plan is made, and refine it afterwards by chatting.</PageHeader>
          {me.data === null && (
            <p className="rounded-[var(--radius-card)] border border-rule bg-card px-4 py-3 text-sm text-ink-soft">
              Fill it in now. You&apos;ll{" "}
              <Link href="/signin?next=/plan" className="font-semibold text-ink underline underline-offset-4">
                sign in
              </Link>{" "}
              before the plan is created, and your answers are kept.
            </p>
          )}
          {meta.data?.llm_configured === false && (
            <Alert tone="notice" title="Plan generation isn't set up on this server">
              This server has no language model configured, so new plans can&apos;t be created yet.
            </Alert>
          )}
          {meta.isError && (
            <Alert
              tone="notice"
              title="Couldn't reach the planner yet"
              action={
                <Button size="sm" variant="secondary" onClick={() => meta.refetch()}>
                  Try again
                </Button>
              }
            >
              You can keep filling in the form. The server may be waking up, which takes up to a minute.
            </Alert>
          )}
          <PlannerForm
            key={rawDraft ? "draft" : "new"}
            meta={meta.data}
            initial={initial}
            submitting={create.isPending || create.isSuccess}
            serverError={create.error instanceof ApiError && create.error.status === 401 ? null : create.error}
            onSubmit={(req, form) => (me.data === null ? toSignIn(form) : create.mutate({ req, form }))}
            onPlaceCommit={(field, value) => setNames((n) => ({ ...n, [field]: value }))}
          />
        </div>
        {wide && <RoutePreview origin={names.origin || initial?.origin || ""} destination={names.destination || initial?.destination || ""} className="hidden lg:sticky lg:flex lg:top-24 lg:h-[calc(100dvh-8rem)]" />}
      </div>
    </div>
  );
}
