// The public address, for canonical links, the sitemap and share previews. Set NEXT_PUBLIC_SITE_URL
// once you have a custom domain; on Vercel it otherwise follows the project's production URL.
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || (vercel ? `https://${vercel}` : "http://localhost:3000")).replace(/\/+$/, "");
export const SITE_NAME = "Safarnama";
export const SITE_DESCRIPTION =
  "Free AI trip planner: describe your trip and get a day-by-day itinerary on a 3D globe, with every place checked on the map, photos, weather, local tips and a budget added up line by line.";
