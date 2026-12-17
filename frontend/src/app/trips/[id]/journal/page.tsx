"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Dialog } from "@/components/Dialog";
import { RequireAuth } from "@/components/RequireAuth";
import { useToast } from "@/components/Toast";
import { TripMap, type Pin } from "@/components/TripMap";
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, ErrorState, Input, LoadingBlock, Skeleton, Textarea } from "@/components/ui";
import { api, ApiError, errorMessage, type Entry, type Photo, type TripOut } from "@/lib/api";
import { isoDate, longDate } from "@/lib/format";
import { fitForUpload } from "@/lib/photo";
import { checkPhoto, PHOTO_TYPES } from "@/lib/validate";
import { isResourceId } from "@/lib/resource-id";

export default function JournalPage() {
  const { id } = useParams<{ id: string }>();
  if (!isResourceId(id)) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <EmptyState title="Invalid trip link" action={<ButtonLink href="/trips">Browse trips</ButtonLink>}>
          This trip URL isn&apos;t valid.
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <RequireAuth>{() => <Journal tripId={id} />}</RequireAuth>
    </div>
  );
}

function Journal({ tripId }: { tripId: string }) {
  const encodedTripId = encodeURIComponent(tripId);
  const trip = useQuery({ queryKey: ["trip", tripId], queryFn: () => api<TripOut>(`/trips/${encodedTripId}`) });
  const entries = useQuery({ queryKey: ["journal", tripId], queryFn: () => api<Entry[]>(`/trips/${encodedTripId}/journal`) });

  if (trip.isPending) return <LoadingBlock label="Loading journal" />;
  if (trip.isError)
    return trip.error instanceof ApiError && trip.error.status === 404 ? (
      <EmptyState title="Trip not found">It may have been deleted.</EmptyState>
    ) : (
      <ErrorState error={trip.error} onRetry={() => trip.refetch()} />
    );

  const pins: Pin[] = (entries.data ?? []).filter((e) => e.location).map((e) => ({ id: e.id, name: e.place_name, lat: e.location!.lat, lng: e.location!.lng }));

  return (
    <div className="flex flex-col gap-8">
      <title>{`Journal: ${trip.data.title} · PUJA Travels`}</title>
      <div className="flex flex-col gap-1.5 border-b border-rule pb-5">
        <Link href={`/trips/${encodedTripId}`} className="text-sm font-semibold text-ink-soft hover:text-ink">
          ← {trip.data.title}
        </Link>
        <h1 className="text-4xl sm:text-5xl">Journal</h1>
        <p className="text-ink-soft">Places you&apos;ve been, with notes and photos. Places we can find on the map are pinned on the globe.</p>
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <NewEntry tripId={tripId} />
          <section aria-labelledby="entries-title" className="flex flex-col gap-4">
            <h2 id="entries-title" className="text-3xl">
              Entries
            </h2>
            {entries.isPending && <Skeleton className="h-40" />}
            {entries.isError && <ErrorState error={entries.error} onRetry={() => entries.refetch()} title="Entries didn't load" />}
            {entries.data?.length === 0 && <p className="text-ink-soft">No entries yet. Add the first place you visited above.</p>}
            <ol className="flex flex-col gap-4">
              {entries.data?.map((e) => (
                <li key={e.id}>
                  <EntryCard entry={e} tripId={tripId} />
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside>
          <div className="lg:sticky lg:top-24">
            <TripMap itinerary={trip.data.itinerary} pins={pins} className="h-[360px] lg:h-[60dvh]" />
          </div>
        </aside>
      </div>
    </div>
  );
}

function NewEntry({ tripId }: { tripId: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const empty = { place_name: "", note: "", visited_on: "" };
  const [f, setF] = useState(empty);
  const [errors, setErrors] = useState<Partial<typeof empty>>({});
  const add = useMutation({
    mutationFn: () =>
      api<Entry>(`/trips/${encodeURIComponent(tripId)}/journal`, {
        method: "POST",
        body: { place_name: f.place_name.trim(), note: f.note.trim(), visited_on: f.visited_on || null },
      }),
    onSuccess: (e) => {
      qc.setQueryData<Entry[]>(["journal", tripId], (list = []) => [e, ...list]);
      setF(empty);
      toast(e.location ? "Entry added and pinned on the map" : "Entry added. We couldn't find that place on the map.");
    },
    onError: (e) => e instanceof ApiError && setErrors({ place_name: e.fields.place_name, note: e.fields.note, visited_on: e.fields.visited_on }),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Partial<typeof empty> = {};
    const p = f.place_name.trim();
    if (p.length < 2) errs.place_name = "Enter a place, at least 2 characters.";
    else if (p.length > 120) errs.place_name = "Keep it under 120 characters.";
    if (f.note.length > 2000) errs.note = "Keep notes under 2000 characters.";
    setErrors(errs);
    if (!Object.keys(errs).length) add.mutate();
  }
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setF({ ...f, [k]: e.target.value });
    setErrors({ ...errors, [k]: undefined });
  };
  return (
    <Card className="p-5">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <h2 className="text-2xl">Add an entry</h2>
        {add.isError && !(add.error instanceof ApiError && Object.keys(add.error.fields).length) && <Alert title="Entry not added">{errorMessage(add.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <Input label="Place" value={f.place_name} onChange={set("place_name")} error={errors.place_name} placeholder="e.g. Amber Fort" maxLength={120} />
          <Input label="Date visited" optional type="date" max={isoDate(new Date())} value={f.visited_on} onChange={set("visited_on")} error={errors.visited_on} />
        </div>
        <Textarea label="Note" optional value={f.note} onChange={set("note")} error={errors.note} rows={3} maxLength={2000} />
        <Button type="submit" loading={add.isPending} className="self-start">
          Add entry
        </Button>
      </form>
    </Card>
  );
}

function EntryCard({ entry, tripId }: { entry: Entry; tripId: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const patchEntry = (fn: (e: Entry) => Entry | null) =>
    qc.setQueryData<Entry[]>(["journal", tripId], (list = []) => list.flatMap((e) => (e.id === entry.id ? (fn(e) ?? []) : [e])));

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.append("file", await fitForUpload(file), file.name);
      return api<Photo>(`/journal/${entry.id}/photos`, { method: "POST", body });
    },
    onSuccess: (p) => (patchEntry((e) => ({ ...e, photos: [...e.photos, p] })), toast("Photo added")),
    onSettled: () => fileRef.current && (fileRef.current.value = ""),
  });
  const delPhoto = useMutation({
    mutationFn: (pid: string) => api(`/photos/${pid}`, { method: "DELETE" }),
    onSuccess: (_, pid) => (patchEntry((e) => ({ ...e, photos: e.photos.filter((p) => p.id !== pid) })), toast("Photo deleted")),
  });
  const delEntry = useMutation({
    mutationFn: () => api(`/journal/${entry.id}`, { method: "DELETE" }),
    onSuccess: () => (patchEntry(() => null), toast("Entry deleted")),
  });

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const problem = checkPhoto(file);
    setFileError(problem ?? "");
    if (problem) e.target.value = "";
    else upload.mutate(file);
  }

  const fileId = `photo-${entry.id}`;
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xl">{entry.place_name}</h3>
          <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
            {entry.visited_on ? longDate(entry.visited_on) : "No date"}
            {entry.location ? <Badge tone="marigold">Pinned on map</Badge> : <Badge>Not on map</Badge>}
          </p>
        </div>
        <Button size="sm" variant="ghost" className="text-crimson" onClick={() => setConfirm(true)}>
          Delete<span className="sr-only"> entry {entry.place_name}</span>
        </Button>
      </div>
      {entry.note && <p className="max-w-[65ch] whitespace-pre-line">{entry.note}</p>}
      {entry.photos.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {entry.photos.map((p) => (
            <li key={p.id} className="group relative overflow-hidden rounded-md border border-rule bg-paper-deep">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, cookie-authenticated photo served by the API */}
              <img src={p.url} alt={`Photo at ${entry.place_name}`} width={p.width} height={p.height} loading="lazy" className="aspect-square w-full object-cover" />
              <button
                type="button"
                onClick={() => delPhoto.mutate(p.id)}
                disabled={delPhoto.isPending}
                className="absolute top-1.5 right-1.5 rounded-full bg-ink/85 px-2.5 py-1 text-xs font-semibold text-paper hover:bg-crimson focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
              >
                Delete photo
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={fileId} className="text-sm font-semibold">
          Add a photo <span className="font-normal text-ink-faint">(JPEG, PNG or WebP, up to 20 MB)</span>
        </label>
        <input
          ref={fileRef}
          id={fileId}
          type="file"
          accept={PHOTO_TYPES.join(",")}
          onChange={pick}
          disabled={upload.isPending}
          aria-describedby={fileError || upload.isError ? `${fileId}-error` : undefined}
          className="text-sm file:mr-3 file:h-9 file:cursor-pointer file:rounded-[var(--radius-control)] file:border file:border-ink/25 file:bg-card file:px-3 file:font-semibold file:text-ink hover:file:border-ink"
        />
        {upload.isPending && <p className="text-sm text-ink-soft">Uploading…</p>}
        {(fileError || upload.isError) && (
          <p id={`${fileId}-error`} role="alert" className="text-sm text-crimson">
            {fileError || errorMessage(upload.error)}
          </p>
        )}
        {delPhoto.isError && <p role="alert" className="text-sm text-crimson">{errorMessage(delPhoto.error)}</p>}
      </div>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Delete this entry?" description="The note and its photos are deleted. This can't be undone.">
        {delEntry.isError && <Alert title="Entry not deleted">{errorMessage(delEntry.error)}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(false)}>
            Keep entry
          </Button>
          <Button variant="danger" loading={delEntry.isPending} onClick={() => delEntry.mutate()}>
            Delete entry
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}
