import Link from "next/link";
import { Globe } from "@/components/Globe";
import { ButtonLink } from "@/components/ui";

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

export default function Home() {
  const featured = process.env.NEXT_PUBLIC_FEATURED_SHARE_ID;
  return (
    <>
      <section className="relative isolate overflow-hidden border-b border-ink bg-[#05070d] text-paper">
        <div className="absolute inset-y-0 -right-1/3 w-[130%] sm:-right-1/4 sm:w-[95%] lg:-right-[6%] lg:w-[62%]">
          <Globe spin interactive={false} altitude={9_000_000} className="h-full w-full" />
          {/* Blends the starfield's left edge into the page; a CSS mask here stops some browsers drawing the WebGL canvas. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-[#05070d] to-transparent" />
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#05070d] via-[#05070d]/75 to-transparent lg:via-[#05070d]/40" />
        <div className="relative mx-auto flex min-h-[min(46rem,82dvh)] max-w-6xl flex-col justify-center gap-6 px-4 py-16 sm:px-6">
          <p className="font-semibold uppercase tracking-[0.18em] text-marigold">PUJA Travels</p>
          <h1 className="max-w-2xl text-5xl leading-[1.05] sm:text-6xl lg:text-7xl">Trip plans you can check.</h1>
          <p className="max-w-lg text-lg text-paper/80 sm:text-xl">
            Tell us where you&apos;re going, when, with whom and on what budget. You get a day-by-day plan where each place is looked
            up on the map, each day has its weather, and the budget is added up line by line, all on a globe you can spin.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/plan" variant="accent">
              Plan a trip
            </ButtonLink>
            <ButtonLink href="/community" variant="secondary">
              Browse group trips
            </ButtonLink>
          </div>
          {featured && (
            <Link href={`/s/${encodeURIComponent(featured)}`} className="font-semibold text-marigold underline underline-offset-4 hover:text-paper">
              See a plan made with PUJA
            </Link>
          )}
        </div>
      </section>

      <section aria-labelledby="how" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 id="how" className="max-w-2xl text-3xl sm:text-4xl">
          How a plan is made
        </h2>
        <p className="mt-3 max-w-2xl text-lg text-ink-soft">
          The model writes; it doesn&apos;t get the final word on facts. Coordinates, weather and arithmetic come from data and code.
        </p>
        <ol className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-3 border-t-2 border-dashed border-vermilion/60 pt-5">
              <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-ink font-display text-lg text-paper">
                {i + 1}
              </span>
              <h3 className="text-xl">{s.title}</h3>
              <p className="text-ink-soft">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="after" className="border-y border-rule bg-paper-deep/60">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 id="after" className="text-3xl sm:text-4xl">
            After the plan
          </h2>
          <dl className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {AFTER.map((a) => (
              <div key={a.title} className="flex flex-col gap-1.5">
                <dt className="font-display text-xl">{a.title}</dt>
                <dd className="text-ink-soft">{a.body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section aria-labelledby="sources" className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 md:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 id="sources" className="text-3xl sm:text-4xl">
            Where the facts come from
          </h2>
          <p className="mt-3 text-lg text-ink-soft">Free, open sources. Every plan lists the ones it used.</p>
        </div>
        <ul className="flex flex-col divide-y divide-rule border-y border-rule">
          {[
            ["OpenStreetMap", "https://www.openstreetmap.org", "Locations of your destination and of every place in the plan, found through Nominatim and Photon."],
            ["Open-Meteo", "https://open-meteo.com", "Daily forecast, or historical weather for the same dates when the trip is further out."],
            ["Wikivoyage", "https://en.wikivoyage.org", "The destination's travel guide, used as background for the plan."],
            ["CesiumJS", "https://cesium.com/platform/cesiumjs/", "The 3D globe, with Natural Earth II imagery and OpenStreetMap streets up close."],
          ].map(([name, href, what]) => (
            <li key={name} className="flex flex-col gap-1 py-4 sm:flex-row sm:gap-6">
              <a href={href} className="w-40 shrink-0 font-semibold underline decoration-rule underline-offset-4 hover:decoration-ink">
                {name}
              </a>
              <span className="text-ink-soft">{what}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="border-t border-rule bg-ink text-paper">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-3xl sm:text-4xl">Where to next?</h2>
            <p className="mt-2 text-paper/80">A plan takes a minute or two. You can watch each step as it happens.</p>
          </div>
          <ButtonLink href="/plan" variant="accent">
            Plan a trip
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
