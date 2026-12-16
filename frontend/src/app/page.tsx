import Link from "next/link";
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
      <section className="graticule border-b border-rule">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.1fr_1fr] md:py-20">
          <div className="flex flex-col items-start gap-6">
            <h1 className="text-5xl leading-[1.05] sm:text-6xl lg:text-7xl">Trip plans you can check.</h1>
            <p className="max-w-xl text-lg text-ink-soft sm:text-xl">
              Tell us where you&apos;re going, when, with whom and on what budget. You get a day-by-day plan where each place is
              looked up on the map, each day has its weather, and the budget is added up line by line.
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
              <Link href={`/s/${encodeURIComponent(featured)}`} className="font-semibold text-vermilion-deep underline underline-offset-4 hover:text-ink">
                See a plan made with PUJA
              </Link>
            )}
          </div>
          <RouteIllustration />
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
            ["OpenStreetMap", "https://www.openstreetmap.org", "Locations of your destination and of every place in the plan."],
            ["Open-Meteo", "https://open-meteo.com", "Daily forecast, or historical weather for the same dates when the trip is further out."],
            ["Wikivoyage", "https://en.wikivoyage.org", "The destination's travel guide, used as background for the plan."],
            ["OpenFreeMap", "https://openfreemap.org", "Map tiles for the globe."],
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

/** Decorative: a globe drawn as an atlas graticule with a dashed great-circle route and stamped endpoints. */
function RouteIllustration() {
  return (
    <svg viewBox="0 0 440 400" className="mx-auto w-full max-w-md" aria-hidden="true">
      <g fill="none" stroke="var(--color-ink)" strokeOpacity="0.22">
        <circle cx="220" cy="200" r="170" strokeOpacity="0.55" strokeWidth="1.5" />
        {[40, 85, 125, 155].map((rx) => (
          <ellipse key={rx} cx="220" cy="200" rx={rx} ry="170" />
        ))}
        <line x1="220" y1="30" x2="220" y2="370" />
        {[-120, -60, 0, 60, 120].map((dy) => {
          const half = Math.sqrt(170 * 170 - dy * dy);
          return <ellipse key={dy} cx="220" cy={200 + dy} rx={half} ry={half * 0.18} />;
        })}
      </g>
      <path
        d="M128 268 C 150 150, 250 92, 318 128"
        fill="none"
        stroke="var(--color-vermilion)"
        strokeWidth="3"
        strokeDasharray="9 8"
        strokeLinecap="round"
        pathLength={900}
        style={{ ["--path-length" as string]: 900 }}
        className="motion-safe:animate-draw"
      />
      <g className="motion-safe:animate-fade-in">
        <circle cx="128" cy="268" r="8" fill="var(--color-ink)" />
        <g transform="translate(318 128)">
          <circle r="22" fill="var(--color-paper)" stroke="var(--color-vermilion)" strokeWidth="2.5" />
          <circle r="16" fill="none" stroke="var(--color-vermilion)" strokeDasharray="2 2.5" />
          <circle r="6" fill="var(--color-vermilion)" />
        </g>
        {[
          [352, 178, 1],
          [384, 214, 2],
          [348, 246, 3],
        ].map(([x, y, n]) => (
          <g key={n} transform={`translate(${x} ${y})`}>
            <circle r="13" fill="var(--color-marigold)" stroke="var(--color-ink)" strokeWidth="1.5" />
            <text textAnchor="middle" dy="5" fontSize="14" fontFamily="var(--font-display)" fill="var(--color-ink)">
              {n}
            </text>
          </g>
        ))}
        <path d="M330 146 L352 165 M362 190 L376 202 M374 226 L360 236" stroke="var(--color-ink)" strokeWidth="1.5" strokeDasharray="3 4" />
      </g>
    </svg>
  );
}
