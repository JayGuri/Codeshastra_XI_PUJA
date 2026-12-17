import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Providers } from "@/components/Providers";
import "./globals.css";

const display = Fraunces({ subsets: ["latin"], axes: ["opsz", "SOFT"], variable: "--font-fraunces", display: "swap" });
const sans = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Safarnama — your trip, told on a living globe", template: "%s · Safarnama" },
  description:
    "Describe a trip and watch it unfold on a 3D globe: a day-by-day plan with every place checked on the map, photos, local tips, weather and a budget added up line by line.",
};

export const viewport: Viewport = { themeColor: "#060912", colorScheme: "dark" };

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
        <div className="aurora" aria-hidden="true" />
        <Providers>
          <Header />
          <main id="main" className="flex-1">
            {children}
          </main>
          <footer className="no-print border-t border-white/[0.06]">
            <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-ink-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p>
                Maps © <a className="underline hover:text-ink" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, globe by{" "}
                <a className="underline hover:text-ink" href="https://cesium.com/platform/cesiumjs/">CesiumJS</a>, dark streets by{" "}
                <a className="underline hover:text-ink" href="https://www.esri.com">Esri</a>. Photos from{" "}
                <a className="underline hover:text-ink" href="https://www.wikipedia.org">Wikipedia</a>. Weather by{" "}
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
