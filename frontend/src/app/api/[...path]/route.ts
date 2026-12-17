// Same-origin proxy: /api/<path> → ${BACKEND_URL}/api/<path>, resolved per request so one build
// works against any backend. Bodies are streamed both ways (uploads, photos); nothing is cached.

export const dynamic = "force-dynamic";
// Refinement waits on the AI, and a free-tier API host can take about a minute to wake up.
export const maxDuration = 120;

const REQUEST_HEADERS = ["accept", "content-type", "content-length", "cookie", "origin"];
const RESPONSE_HEADERS = ["content-type", "cache-control", "content-disposition", "location", "retry-after", "etag", "last-modified"];

type Ctx = { params: Promise<{ path: string[] }> };

async function proxy(req: Request, { params }: Ctx): Promise<Response> {
  const { path } = await params;
  if (path.some((s) => s === "." || s === ".." || s === "")) return error(400, "bad_request", "Invalid path");

  const backend = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");
  const target = `${backend}/api/${path.map(encodeURIComponent).join("/")}${new URL(req.url).search}`;

  const headers = new Headers();
  for (const h of REQUEST_HEADERS) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  // Never pass on a client-supplied X-Forwarded-For (spoofable; the backend throttles logins per IP).
  // Behind a trusted edge, set TRUSTED_IP_HEADER (e.g. x-real-ip) to the header that edge sets.
  const ipHeader = process.env.TRUSTED_IP_HEADER?.toLowerCase();
  const ip = ipHeader ? req.headers.get(ipHeader)?.split(",")[0].trim() : undefined;
  if (ip) headers.set("x-forwarded-for", ip);
  // Shared with the API (its PROXY_SECRET), which then answers only requests that came through here.
  const secret = process.env.PROXY_SECRET;
  if (secret) headers.set("x-proxy-secret", secret);
  const hasBody = req.method !== "GET" && req.method !== "HEAD";

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers,
      body: hasBody ? req.body : undefined,
      // @ts-expect-error -- Node's fetch needs duplex for a streamed request body; not in the DOM types.
      duplex: hasBody ? "half" : undefined,
      redirect: "manual",
      cache: "no-store",
      signal: req.signal,
    });
  } catch {
    return error(502, "backend_unavailable", "The planning service isn't reachable right now. Try again in a moment.");
  }

  const out = new Headers();
  for (const h of RESPONSE_HEADERS) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  for (const c of upstream.headers.getSetCookie()) out.append("set-cookie", c);
  if (!out.has("cache-control")) out.set("cache-control", "no-store");

  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out });
}

function error(status: number, code: string, message: string) {
  return Response.json({ error: { code, message, details: null } }, { status, headers: { "cache-control": "no-store" } });
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE, proxy as HEAD };
