"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError, errorMessage, type ListingDetail, type Message, type RefineOut, type TripOut, type Version } from "@/lib/api";
import { ago, money } from "@/lib/format";
import { Dialog } from "./Dialog";
import { useToast } from "./Toast";
import { Alert, Badge, Button, cx, ErrorState, Input, Skeleton, Textarea } from "./ui";

const SUGGESTIONS = ["Make the first day more relaxed", "Add a vegetarian dinner each evening", "Swap one sight for a local market"];

// ── Refinement chat ───────────────────────────────────────────────────────────────────────────

export function RefineChat({ trip }: { trip: TripOut }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const messages = useQuery({ queryKey: ["messages", trip.id], queryFn: () => api<Message[]>(`/trips/${trip.id}/messages`) });
  const send = useMutation({
    mutationFn: (content: string) => api<RefineOut>(`/trips/${trip.id}/messages`, { method: "POST", body: { content } }),
    onSuccess: (res) => {
      qc.setQueryData(["trip", trip.id], res.trip);
      qc.setQueryData<Message[]>(["messages", trip.id], (m = []) => [...m, res.user_message, res.assistant_message]);
      qc.invalidateQueries({ queryKey: ["versions", trip.id] });
      setText("");
      if (res.changed) toast(`Plan updated: saved as version ${res.trip.version}`);
    },
  });

  const count = (messages.data?.length ?? 0) + (send.isPending ? 1 : 0);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || send.isPending) return;
    send.mutate(t);
  }

  const tooLong = text.length > 1000;
  return (
    <section aria-labelledby="chat-title" className="flex h-full min-h-0 flex-col gap-3">
      <div>
        <h2 id="chat-title" className="text-2xl">
          Refine the plan
        </h2>
        <p className="text-sm text-ink-soft">Ask for changes to the days. Each change is saved as a new version you can restore.</p>
      </div>
      <ol ref={listRef} aria-label="Conversation" className="flex min-h-32 flex-1 flex-col gap-3 overflow-y-auto rounded-[var(--radius-card)] border border-rule bg-card p-3">
        {messages.isPending && (
          <li>
            <Skeleton className="h-14 w-3/4" />
          </li>
        )}
        {messages.isError && (
          <li>
            <ErrorState error={messages.error} onRetry={() => messages.refetch()} title="Messages didn't load" />
          </li>
        )}
        {messages.data?.length === 0 && !send.isPending && (
          <li className="flex flex-col gap-2 p-2 text-sm text-ink-soft">
            <p>No changes yet. Try one of these:</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => setText(s)} className="rounded-full border border-ink/25 px-3 py-1.5 text-left text-ink hover:border-ink">
                  {s}
                </button>
              ))}
            </div>
          </li>
        )}
        {messages.data?.map((m) => <Bubble key={m.id} m={m} />)}
        {send.isPending && (
          <>
            <Bubble m={{ id: "pending", role: "user", content: send.variables, version: null, created_at: new Date().toISOString() }} />
            <li role="status" className="flex items-center gap-2 text-sm text-ink-soft">
              <span className="size-2 animate-pulse rounded-full bg-vermilion" aria-hidden="true" />
              Revising the plan. This can take a minute or two.
            </li>
          </>
        )}
      </ol>
      {send.isError && <Alert title="That change wasn't made">{errorMessage(send.error)}</Alert>}
      <form onSubmit={submit} className="flex flex-col gap-2">
        <Textarea
          label="Your request"
          name="message"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) submit(e);
          }}
          error={tooLong ? `Keep it under 1000 characters (${text.length} now).` : undefined}
          hint="Enter to send, Shift+Enter for a new line."
          placeholder="e.g. Move the fort visit to the morning of day 2"
        />
        <Button type="submit" loading={send.isPending} disabled={!text.trim() || tooLong} className="self-end">
          Send
        </Button>
      </form>
    </section>
  );
}

function Bubble({ m }: { m: Message }) {
  const mine = m.role === "user";
  return (
    <li className={cx("flex max-w-[88%] flex-col gap-1", mine ? "self-end items-end" : "self-start")}>
      <p className={cx("rounded-2xl px-3.5 py-2 whitespace-pre-wrap", mine ? "rounded-br-sm bg-ink text-paper" : "rounded-bl-sm border border-rule bg-paper")}>
        <span className="sr-only">{mine ? "You: " : "Safarnama: "}</span>
        {m.content}
      </p>
      {!mine && m.version != null && <Badge tone="marigold">Saved as version {m.version}</Badge>}
    </li>
  );
}

// ── Versions ──────────────────────────────────────────────────────────────────────────────────

const SOURCE: Record<string, string> = { generated: "Generated", refined: "Refined", restored: "Restored", cloned: "Copied" };

export function VersionsDialog({ trip, open, onClose }: { trip: TripOut; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const versions = useQuery({ queryKey: ["versions", trip.id], queryFn: () => api<Version[]>(`/trips/${trip.id}/versions`), enabled: open });
  const restore = useMutation({
    mutationFn: (n: number) => api<TripOut>(`/trips/${trip.id}/versions/${n}/restore`, { method: "POST" }),
    onSuccess: (t, n) => {
      qc.setQueryData(["trip", trip.id], t);
      qc.invalidateQueries({ queryKey: ["versions", trip.id] });
      toast(`Restored version ${n} as version ${t.version}`);
      onClose();
    },
  });
  return (
    <Dialog open={open} onClose={onClose} title="Version history" description="Restoring a version saves it as a new version, so nothing is lost." wide>
      {versions.isPending && <Skeleton className="h-40" />}
      {versions.isError && <ErrorState error={versions.error} onRetry={() => versions.refetch()} />}
      {restore.isError && <Alert title="Version not restored">{errorMessage(restore.error)}</Alert>}
      {versions.data && (
        <ol className="flex flex-col divide-y divide-rule border-y border-rule">
          {[...versions.data].reverse().map((v) => (
            <li key={v.number} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-0.5">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  Version {v.number}
                  <Badge>{SOURCE[v.source] ?? v.source}</Badge>
                  {v.is_current && <Badge tone="ink">Current</Badge>}
                </p>
                <p className="text-sm text-ink-soft">{v.summary}</p>
                <p className="text-xs text-ink-faint">{ago(v.created_at)}</p>
              </div>
              {!v.is_current && (
                <Button size="sm" variant="secondary" loading={restore.isPending && restore.variables === v.number} disabled={restore.isPending} onClick={() => restore.mutate(v.number)}>
                  Restore<span className="sr-only"> version {v.number}</span>
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}

// ── Share ─────────────────────────────────────────────────────────────────────────────────────

export function ShareDialog({ trip, open, onClose }: { trip: TripOut; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const patch = useMutation({
    mutationFn: (shared: boolean) => api<TripOut>(`/trips/${trip.id}`, { method: "PATCH", body: { shared } }),
    onSuccess: (t) => qc.setQueryData(["trip", trip.id], t),
  });
  const url = trip.share_id ? `${window.location.origin}/s/${trip.share_id}` : "";
  const inputRef = useRef<HTMLInputElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      inputRef.current?.select();
      toast("Select the link and copy it", "error");
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Share this plan" description="Anyone with the link can read the plan. They can't change it, see your chat or your journal.">
      <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[var(--radius-control)] border border-rule bg-paper p-3">
        <span className="font-semibold">Share with a link</span>
        <input
          type="checkbox"
          role="switch"
          checked={!!trip.share_id}
          disabled={patch.isPending}
          onChange={(e) => patch.mutate(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="relative h-7 w-12 shrink-0 rounded-full bg-ink/25 transition-colors peer-checked:bg-leaf peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-vermilion after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5"
        />
      </label>
      {patch.isError && <Alert title="Sharing wasn't updated">{errorMessage(patch.error)}</Alert>}
      {trip.share_id ? (
        <div className="flex items-end gap-2">
          <Input ref={inputRef} label="Link" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="flex-1" />
          <Button onClick={copy}>Copy</Button>
        </div>
      ) : (
        <p className="text-sm text-ink-soft">Sharing is off. Turning it off later stops the old link from working.</p>
      )}
    </Dialog>
  );
}

// ── Rename ────────────────────────────────────────────────────────────────────────────────────

export function RenameDialog({ trip, open, onClose }: { trip: TripOut; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(trip.title);
  const [error, setError] = useState("");
  const patch = useMutation({
    mutationFn: (t: string) => api<TripOut>(`/trips/${trip.id}`, { method: "PATCH", body: { title: t } }),
    onSuccess: (t) => {
      qc.setQueryData(["trip", trip.id], t);
      qc.invalidateQueries({ queryKey: ["trips"] });
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? (e.fields.title ?? e.message) : errorMessage(e)),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return setError("Enter a name.");
    if (t.length > 120) return setError("Keep it under 120 characters.");
    patch.mutate(t);
  }
  return (
    <Dialog open={open} onClose={onClose} title="Rename trip">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label="Name" value={title} maxLength={120} onChange={(e) => (setTitle(e.target.value), setError(""))} error={error} autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={patch.isPending}>
            Save name
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ── Delete ────────────────────────────────────────────────────────────────────────────────────

export function DeleteTripDialog({ trip, open, onClose }: { trip: TripOut; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const del = useMutation({
    mutationFn: () => api(`/trips/${trip.id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: ["trip", trip.id] });
      qc.invalidateQueries({ queryKey: ["trips"] });
      toast("Trip deleted");
      router.push("/trips");
    },
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Delete this trip?"
      description="The plan, its versions, chat, share link, journal and photos are deleted. A community listing made from it is removed too. This can't be undone."
    >
      {del.isError && <Alert title="Trip not deleted">{errorMessage(del.error)}</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Keep trip
        </Button>
        <Button variant="danger" loading={del.isPending || del.isSuccess} onClick={() => del.mutate()}>
          Delete trip
        </Button>
      </div>
    </Dialog>
  );
}

// ── Publish to community ──────────────────────────────────────────────────────────────────────

type ListingForm = { title: string; description: string; capacity: string; price: string };

export function validateListing(f: ListingForm): Partial<ListingForm> {
  const e: Partial<ListingForm> = {};
  const t = f.title.trim();
  if (t.length < 3) e.title = "Use at least 3 characters.";
  else if (t.length > 120) e.title = "Keep it under 120 characters.";
  const d = f.description.trim();
  if (d.length < 10) e.description = "Write at least 10 characters so people know what to expect.";
  else if (d.length > 1000) e.description = "Keep it under 1000 characters.";
  const c = Number(f.capacity);
  if (!/^\d+$/.test(f.capacity.trim()) || c < 2 || c > 50) e.capacity = "Enter a whole number from 2 to 50.";
  const p = Number(f.price);
  if (f.price.trim() === "" || !Number.isFinite(p) || p < 0) e.price = "Enter 0 or more.";
  else if (p > 10_000_000) e.price = "That price is too high.";
  return e;
}

export function PublishDialog({ trip, open, onClose }: { trip: TripOut; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const cur = trip.itinerary?.currency ?? "INR";
  const [f, setF] = useState<ListingForm>({ title: trip.title, description: "", capacity: String(Math.max(2, trip.travelers + 2)), price: "" });
  const [errors, setErrors] = useState<Partial<ListingForm>>({});
  const publish = useMutation({
    mutationFn: () =>
      api<ListingDetail>("/community", {
        method: "POST",
        body: { trip_id: trip.id, title: f.title.trim(), description: f.description.trim(), capacity: Number(f.capacity), price_per_person: Number(f.price) },
      }),
    onSuccess: (l) => {
      qc.invalidateQueries({ queryKey: ["trip", trip.id] });
      qc.invalidateQueries({ queryKey: ["community"] });
      toast("Published to the community");
      router.push(`/community/${l.id}`);
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors({ title: e.fields.title, description: e.fields.description, capacity: e.fields.capacity, price: e.fields.price_per_person });
    },
  });
  const set = (k: keyof ListingForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setF({ ...f, [k]: e.target.value });
    setErrors({ ...errors, [k]: undefined });
  };
  function submit(e: FormEvent) {
    e.preventDefault();
    const errs = validateListing(f);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    publish.mutate();
  }
  const price = Number(f.price);
  return (
    <Dialog open={open} onClose={onClose} title="Publish as a group trip" description="Other travellers can read the plan and join until seats run out. You can remove the listing at any time." wide>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {publish.isError && <Alert title="Not published">{errorMessage(publish.error)}</Alert>}
        <Input label="Title" value={f.title} onChange={set("title")} error={errors.title} maxLength={120} />
        <Textarea
          label="Description"
          value={f.description}
          onChange={set("description")}
          error={errors.description}
          hint="Who it suits, how you'll split costs, how to reach you once someone joins."
          maxLength={1000}
          rows={4}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Total seats" type="number" inputMode="numeric" min={2} max={50} value={f.capacity} onChange={set("capacity")} error={errors.capacity} hint="Including you." />
          <Input
            label={`Price per person (${cur})`}
            inputMode="decimal"
            value={f.price}
            onChange={set("price")}
            error={errors.price}
            hint={price > 0 ? `${money(price, cur)} each. 0 means free.` : "What each member pays you. 0 means free."}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="accent" loading={publish.isPending}>
            Publish
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ListingLink({ id }: { id: string }) {
  return (
    <Link href={`/community/${id}`} className="font-semibold underline underline-offset-4">
      View community listing
    </Link>
  );
}
