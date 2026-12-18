import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui";

export const metadata: Metadata = {
  title: "About",
  description: "How Safarnama plans trips: real places checked on the map, live weather, Wikivoyage guides and budgets that add up. Built at Codeshastra XI.",
  alternates: { canonical: "/about" },
};

const TEAM = ["Jay Guri", "Ayush Patel", "Pakshal Jain", "Udit Sevak"];

export default function About() {
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-12 px-4 py-12 sm:px-6">
      <header className="flex flex-col gap-4 border-b border-rule pb-8">
        <h1 className="text-5xl sm:text-6xl">About Safarnama</h1>
        <p className="text-xl text-ink-soft">
          A trip planner that drafts a day-by-day itinerary with a language model, then checks it against open data before showing it to you.
        </p>
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="text-3xl">The problem</h2>
        <p className="text-lg leading-relaxed">
          Planning a trip means juggling guidebooks, maps, weather sites and a spreadsheet for the budget. Chatbots can write a plausible
          itinerary in seconds, but they also invent restaurants, put a museum in the wrong city and guess at costs. A plan you can&apos;t trust
          sends you back to checking everything by hand.
        </p>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-3xl">How it works</h2>
        <ul className="flex flex-col gap-3 text-lg leading-relaxed">
          <li>
            <strong>Facts come from data.</strong> Your destination is located with OpenStreetMap, the weather for your dates comes from
            Open-Meteo, and the destination&apos;s Wikivoyage guide is given to the model as background.
          </li>
          <li>
            <strong>The model writes the plan.</strong> It drafts an outline, then each day separately, using your interests, pace, group and
            budget.
          </li>
          <li>
            <strong>Code checks it.</strong> Every place is looked up near the destination. Places that can&apos;t be found are marked instead of
            pinned somewhere wrong. The budget is added up from the estimates by code, not by the model.
          </li>
          <li>
            <strong>You stay in control.</strong> Ask for changes in plain words; only the affected days change, and every version can be restored.
          </li>
        </ul>
        <p className="text-ink-soft">
          Costs are estimates for planning, not quotes. Check opening hours, prices and travel advisories before you go.
        </p>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-3xl">Data sources</h2>
        <ul className="flex flex-col gap-2 text-lg">
          <li>
            <a className="underline underline-offset-4" href="https://www.openstreetmap.org/copyright">
              OpenStreetMap
            </a>{" "}
            contributors, via Nominatim and Photon, for locations.
          </li>
          <li>
            <a className="underline underline-offset-4" href="https://open-meteo.com">
              Open-Meteo
            </a>{" "}
            for forecasts and historical weather.
          </li>
          <li>
            <a className="underline underline-offset-4" href="https://en.wikivoyage.org">
              Wikivoyage
            </a>{" "}
            for destination guides (CC BY-SA).
          </li>
          <li>
            <a className="underline underline-offset-4" href="https://cesium.com/platform/cesiumjs/">
              CesiumJS
            </a>{" "}
            for the 3D globe, with Natural Earth II imagery and OpenStreetMap streets up close (or Cesium ion terrain and aerial imagery when a token is set).
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-5">
        <h2 className="text-3xl">The team</h2>
        <p className="text-lg leading-relaxed">
          Safarnama (first called PUJA Travels) started at the Codeshastra XI hackathon, built by four students. It has since been rebuilt into the app you&apos;re
          using now.
        </p>
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {TEAM.map((name) => (
            <li key={name} className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-rule bg-card p-5 text-center">
              <span aria-hidden="true" className="grid size-16 place-items-center rounded-full border-2 border-dashed border-vermilion font-display text-2xl text-vermilion-deep">
                {name
                  .split(" ")
                  .map((p) => p[0])
                  .join("")}
              </span>
              <span className="font-semibold">{name}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap gap-3 border-t border-rule pt-8">
        <ButtonLink href="/plan">
          Plan a trip
        </ButtonLink>
        <ButtonLink href="/community" variant="secondary">
          Browse group trips
        </ButtonLink>
      </div>
    </article>
  );
}
