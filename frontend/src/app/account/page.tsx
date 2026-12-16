"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/Dialog";
import { RequireAuth } from "@/components/RequireAuth";
import { useToast } from "@/components/Toast";
import { Alert, Button, Card, PageHeader } from "@/components/ui";
import { api, errorMessage, type User } from "@/lib/api";
import { longDate } from "@/lib/format";

export default function AccountPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <title>Account · PUJA Travels</title>
      <RequireAuth>{(user) => <Account user={user} />}</RequireAuth>
    </div>
  );
}

function Account({ user }: { user: User }) {
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<"" | "signout" | "delete">("");
  const [error, setError] = useState("");

  async function leave(kind: "signout" | "delete") {
    setBusy(kind);
    setError("");
    try {
      if (kind === "delete") await api("/auth/me", { method: "DELETE" });
      else await api("/auth/logout", { method: "POST" });
    } catch (e) {
      if (kind === "delete") {
        setBusy("");
        setError(errorMessage(e));
        return;
      }
    }
    qc.clear();
    qc.setQueryData(["me"], null);
    toast(kind === "delete" ? "Account deleted" : "Signed out");
    router.push("/");
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Account" />
      <Card className="p-6">
        <dl className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <dt className="font-semibold">Name</dt>
          <dd>{user.name}</dd>
          <dt className="font-semibold">Email</dt>
          <dd className="break-all">{user.email}</dd>
          <dt className="font-semibold">Member since</dt>
          <dd>{longDate(user.created_at)}</dd>
        </dl>
        <Button variant="secondary" className="mt-6" loading={busy === "signout"} onClick={() => leave("signout")}>
          Sign out
        </Button>
      </Card>

      <section aria-labelledby="danger" className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-crimson/40 p-6">
        <h2 id="danger" className="text-2xl">
          Delete account
        </h2>
        <p className="text-ink-soft">
          Deletes your account and everything in it: trips, versions, shared links, community listings you organise, seats you&apos;ve
          joined, and journal photos. This can&apos;t be undone.
        </p>
        <Button variant="danger" className="self-start" onClick={() => setConfirm(true)}>
          Delete account…
        </Button>
      </section>

      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Delete your account?" description={`All data for ${user.email} will be removed permanently.`}>
        {error && <Alert title="Account not deleted">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(false)}>
            Keep account
          </Button>
          <Button variant="danger" loading={busy === "delete"} onClick={() => leave("delete")}>
            Delete account
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
