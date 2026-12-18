import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Plan a trip",
  description: "Tell Safarnama where you are going, who is coming and what you love. Get a free day-by-day itinerary with real places, photos, weather and a budget.",
  alternates: { canonical: "/plan" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
