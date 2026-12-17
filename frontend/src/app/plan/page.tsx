"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PlannerForm } from "@/components/PlannerForm";
import { RoutePreview } from "@/components/RoutePreview";
import { RequireAuth } from "@/components/RequireAuth";
import { Alert, Button, LoadingBlock, PageHeader } from "@/components/ui";
import { api, type TripOut, type TripRequest } from "@/lib/api";
import { useMeta } from "@/lib/hooks";

export default function PlanPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <title>Plan a trip · PUJA Travels</title>
      <RequireAuth>{() => <Planner />}</RequireAuth>
    </div>
  );
}

function Planner() {
  const meta = useMeta();
  const router = useRouter();
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: (req: TripRequest) => api<TripOut>("/trips", { method: "POST", body: req }),
    onSuccess: (trip) => {
      qc.setQueryData(["trip", trip.id], trip);
      qc.invalidateQueries({ queryKey: ["trips"] });
      router.push(`/trips/${trip.id}`);
    },
  });

  const [names, setNames] = useState({ origin: "", destination: "" });

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col gap-8">
        <PageHeader title="Plan a trip">Five short steps. You can change anything before the plan is made, and refine it afterwards by chatting.</PageHeader>
        {meta.data?.llm_configured === false && (
          <Alert tone="notice" title="Plan generation isn't set up on this server">
            This server has no language model configured, so new plans can&apos;t be created. If you run this server, set{" "}
            <code className="rounded bg-paper-deep px-1">LLM_PROVIDER</code> and <code className="rounded bg-paper-deep px-1">LLM_MODEL</code> (and an API key
            if your provider needs one) as described in <code className="rounded bg-paper-deep px-1">backend/.env.example</code>, then restart the backend.
          </Alert>
        )}
        {meta.isError && (
          <Alert
            tone="notice"
            title="Trip options didn't load"
            action={
              <Button size="sm" variant="secondary" onClick={() => meta.refetch()}>
                Try again
              </Button>
            }
          >
            You can still fill in the form; suggested interests will appear once options load.
          </Alert>
        )}
        {meta.isPending ? (
          <LoadingBlock label="Loading trip options" />
        ) : (
          <PlannerForm
            meta={meta.data}
            submitting={create.isPending || create.isSuccess}
            serverError={create.error}
            onSubmit={(req) => create.mutate(req)}
            onPlaceCommit={(field, value) => setNames((n) => ({ ...n, [field]: value }))}
          />
        )}
      </div>
      <RoutePreview origin={names.origin} destination={names.destination} className="lg:sticky lg:top-24 lg:h-[calc(100dvh-8rem)]" />
    </div>
  );
}
