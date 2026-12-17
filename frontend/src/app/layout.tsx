import type { Metadata, Viewport } from "next";
import { Public_Sans, Young_Serif } from "next/font/google";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Providers } from "@/components/Providers";
import "./globals.css";

const display = Young_Serif({ weight: "400", subsets: ["latin"], variable: "--font-young-serif", display: "swap" });
const sans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "PUJA Travels — trip plans you can check", template: "%s · PUJA Travels" },
  description:
    "Describe a trip and get a day-by-day plan with places checked against OpenStreetMap, weather from Open-Meteo and a budget added up line by line.",
};

export const viewport: Viewport = { themeColor: "#f4efe3" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${display.variable} ${sans.variable}`}>
      <body className="flex min-h-dvh flex-col antialiased">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <Providers>
          <Header />
          <main id="main" className="flex-1">
            {children}
          </main>
          <footer className="no-print border-t border-rule">
            <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-ink-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p>
                Maps © <a className="underline hover:text-ink" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, globe by{" "}
                <a className="underline hover:text-ink" href="https://cesium.com/platform/cesiumjs/">CesiumJS</a>. Weather by{" "}
                <a className="underline hover:text-ink" href="https://open-meteo.com">Open-Meteo</a>. Guides from{" "}
                <a className="underline hover:text-ink" href="https://en.wikivoyage.org">Wikivoyage</a>.
              </p>
              <nav aria-label="Footer" className="flex gap-4">
                <Link className="hover:text-ink" href="/about">
                  About
                </Link>
                <Link className="hover:text-ink" href="/community">
                  Community
                </Link>
              </nav>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
