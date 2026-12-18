import type { Metadata } from "next";
import Link from "next/link";
import { Globe } from "@/components/Globe";
import { ButtonLink } from "@/components/ui";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

const STEPS = [
  {
    title: "You describe the trip",
    body: "Origin, destination, dates, who is going, a budget in rupees, what you enjoy and anything we should know: diet, mobility, must-sees.",
  },
  {
    title: "We gather facts first",
    body: "Your destination is located on OpenStreetMap, its Wikivoyage guide is read, and Open-Meteo supplies the forecast, or past weather for dates further out.",
  },
  {
    title: "A language model drafts the days",
    body: "An outline first, then each day on its own, so long trips stay coherent. Every place it names is looked up near your destination.",
  },
  {
    title: "Code checks the result",
    body: "Places that can't be found are marked unverified instead of pinned in the wrong spot. Costs are added up per category and compared with your budget.",
  },
];

const AFTER = [
  { title: "Refine by chatting", body: "Ask for a slower morning or a vegetarian dinner. Only the days that change are rewritten, and every change is a version you can restore." },
  { title: "Share a read-only link", body: "Send the plan to the people you're travelling with. They don't need an account to read it." },
  { title: "Travel as a group", body: "Publish a plan to the community with a seat count and price per person, or join someone else's trip." },
  { title: "Keep a journal", body: "Add places, notes and photos as you go. Each entry is pinned on the trip's globe." },
];

const SOURCES = [
  ["OpenStreetMap", "https://www.openstreetmap.org", "Locations of your destination and of every place in the plan, found through Nominatim and Photon."],
  ["Open-Meteo", "https://open-meteo.com", "Daily forecast, or historical weather for the same dates when the trip is further out."],
  ["Wikivoyage & Wikipedia", "https://en.wikivoyage.org", "The destination's travel guide, and a photo of each place from the Wikipedia article about it."],
  ["CesiumJS & Esri", "https://cesium.com/platform/cesiumjs/", "The 3D globe, with Natural Earth II imagery and Esri's dark street map up close. Day routes follow real roads (OSRM)."],
];

const PREVIEW = [
  { n: 1, t: "09:00", title: "Sunrise at the old fort", cat: "Sight", c: "#c2532f" },
  { n: 2, t: "12:30", title: "Thali at a family-run canteen", cat: "Food", c: "#c2532f" },
  { n: 3, t: "16:00", title: "Lakeside walk to the ghats", cat: "Activity", c: "#c2532f" },
];

export const metadata: Metadata = { alternates: { canonical: "/" } };

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  applicationCategory: "TravelApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
};

export default function Home() {
  const featured = process.env.NEXT_PUBLIC_FEATURED_SHARE_ID;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-14 pb-20 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <div className="flex flex-col gap-7">
          <p className="animate-rise w-fit rounded-full border border-rule bg-card px-3.5 py-1.5 text-sm font-medium text-ink-soft">
            AI trip planner on a 3D globe
          </p>
          <h1 className="animate-rise text-5xl leading-[1.04] [animation-delay:80ms] sm:text-6xl lg:text-7xl">
            Every trip, <span className="text-gleam italic">told as a story</span> you can see.
          </h1>
          <p className="animate-rise max-w-xl text-lg text-ink-soft [animation-delay:160ms] sm:text-xl">
            Say where, when, with whom and on what budget. Safarnama drafts a day-by-day journey, checks every place on the map, adds photos,
            weather and real road routes, and lays it all out on the globe.
          </p>
          <div className="animate-rise flex flex-wrap gap-3 [animation-delay:240ms]">
            <ButtonLink href="/plan" size="lg">
              Plan my trip
            </ButtonLink>
            <ButtonLink href="/community" variant="secondary" size="lg">
              Browse group trips
            </ButtonLink>
          </div>
          {featured && (
            <Link
              href={`/s/${encodeURIComponent(featured)}`}
              className="animate-rise w-fit font-semibold text-vermilion underline decoration-vermilion/40 underline-offset-4 [animation-delay:320ms] hover:decoration-vermilion"
            >
              See a finished plan →
            </Link>
          )}
        </div>
        <div className="animate-rise relative aspect-square [animation-delay:200ms]">
          <Globe spin defer poster="/images/globe-poster.png" interactive={false} altitude={10_500_000} className="h-full w-full" />
        </div>
      </section>

      <section aria-labelledby="what" className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-24 sm:px-6 lg:grid-cols-[1fr_1.1fr]">
        <div className="reveal flex flex-col gap-4">
          <p className="text-xs font-semibold tracking-[0.2em] text-vermilion uppercase">A visual guide, not a wall of text</p>
          <h2 id="what" className="text-4xl sm:text-5xl">
            See your days before you live them.
          </h2>
          <p className="text-lg text-ink-soft">
            Each day gets its own colour, traced along real streets on the globe. Every stop is a card with a photo, timing, cost and an
            insider tip. Tap a card and the camera flies there; tap a beacon on the globe and the plan scrolls to it.
          </p>
        </div>
        <div className="reveal relative" aria-hidden="true">
                    <div className="glass rounded-[var(--radius-card)] p-6 shadow-lift">
            <div className="flex items-end gap-4">
              <span className="font-display text-6xl leading-[0.8] text-vermilion ">01</span>
              <div>
                <p className="font-display text-2xl">Forts, food and the lake</p>
                <p className="text-sm text-ink-soft">Old City · 24–31 °C, clear</p>
              </div>
            </div>
            <ol className="relative mt-6 flex flex-col gap-3">
              <span className="absolute top-3 bottom-3 left-[1.05rem] w-0.5 bg-gradient-to-b from-vermilion to-transparent" />
              {PREVIEW.map((p) => (
                <li key={p.n} className="flex items-center gap-3">
                  <span className="relative z-10 grid size-9 shrink-0 place-items-center rounded-full border-2 border-vermilion bg-paper text-sm font-bold ">
                    {p.n}
                  </span>
                  <span className="flex flex-1 items-center justify-between gap-3 rounded-2xl border border-ink/[0.08] bg-card px-4 py-3">
                    <span>
                      <span className="block text-xs font-semibold tracking-wide text-vermilion uppercase">{p.cat}</span>
                      <span className="font-display text-lg">{p.title}</span>
                    </span>
                    <span className="tabular text-sm text-ink-faint">{p.t}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-4 flex gap-2 rounded-xl border border-marigold/25 bg-marigold-soft px-3 py-2 text-sm">
              <span className="font-semibold text-vermilion">Insider tip:</span> go before 9 to beat the tour buses.
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="how" className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <p className="text-xs font-semibold tracking-[0.2em] text-vermilion uppercase">Under the hood</p>
        <h2 id="how" className="max-w-2xl text-4xl sm:text-5xl">
          How a plan is made
        </h2>
        <p className="mt-3 max-w-2xl text-lg text-ink-soft">
          The model writes; it doesn&apos;t get the final word on facts. Coordinates, weather, photos and arithmetic come from data and code.
        </p>
        <ol className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className="reveal group relative flex flex-col gap-3 overflow-hidden rounded-[var(--radius-card)] border border-ink/[0.08] bg-card p-6 transition-colors hover:border-vermilion/40"
            >
              <span aria-hidden="true" className="font-display text-5xl text-gleam">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="text-xl">{s.title}</h3>
              <p className="text-ink-soft">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="after" className="border-y border-ink/[0.06] bg-paper-deep/50">
        <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
          <p className="text-xs font-semibold tracking-[0.2em] text-vermilion uppercase">On the road</p>
          <h2 id="after" className="text-4xl sm:text-5xl">
            After the plan
          </h2>
          <dl className="mt-10 grid gap-5 sm:grid-cols-2">
            {AFTER.map((a) => (
              <div key={a.title} className="reveal flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-rule bg-card p-6">
                <dt className="font-display text-2xl">{a.title}</dt>
                <dd className="text-ink-soft">{a.body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section aria-labelledby="sources" className="mx-auto grid max-w-6xl gap-8 px-4 py-24 sm:px-6 md:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 id="sources" className="text-4xl sm:text-5xl">
            Where the facts come from
          </h2>
          <p className="mt-3 text-lg text-ink-soft">Free, open sources. Every plan lists the ones it used.</p>
        </div>
        <ul className="flex flex-col divide-y divide-ink/[0.08] border-y border-ink/[0.08]">
          {SOURCES.map(([name, href, what]) => (
            <li key={name} className="flex flex-col gap-1 py-4 sm:flex-row sm:gap-6">
              <a href={href} className="w-44 shrink-0 font-semibold underline decoration-ink/20 underline-offset-4 hover:decoration-marigold">
                {name}
              </a>
              <span className="text-ink-soft">{what}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="border-t border-rule bg-paper-deep">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-20 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-4xl sm:text-5xl">Where to next?</h2>
            <p className="mt-2 text-lg text-ink-soft">A plan takes a minute or two. You can watch each step as it happens.</p>
          </div>
          <ButtonLink href="/plan" size="lg">
            Plan my trip
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
