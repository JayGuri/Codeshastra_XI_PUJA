import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Providers } from "@/components/Providers";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

const display = Fraunces({ subsets: ["latin"], axes: ["opsz", "SOFT"], variable: "--font-fraunces", display: "swap" });
const sans = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Safarnama — free AI trip planner on a 3D globe", template: "%s · Safarnama" },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["AI trip planner", "travel itinerary", "itinerary generator", "India travel", "trip planner", "travel budget", "3D globe"],
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en_IN", title: "Safarnama — your trip, told on a living globe", description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: "Safarnama — your trip, told on a living globe", description: SITE_DESCRIPTION },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } },
  // Google Search Console → "HTML tag" method: paste only the content="…" value into this env var.
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : undefined,
};

export const viewport: Viewport = { themeColor: "#f6f1e9", colorScheme: "light" };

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
          <footer className="no-print border-t border-ink/[0.06]">
            <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-ink-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p>
                Maps © <a className="underline hover:text-ink" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, globe by{" "}
                <a className="underline hover:text-ink" href="https://cesium.com/platform/cesiumjs/">CesiumJS</a>, imagery and streets by{" "}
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
