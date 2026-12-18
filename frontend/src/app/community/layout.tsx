import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Community trips",
  description: "Browse real trip plans shared by travellers: day-by-day itineraries with places, costs and tips you can copy and make your own.",
  alternates: { canonical: "/community" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
