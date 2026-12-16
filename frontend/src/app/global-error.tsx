"use client";

// Last-resort boundary when the root layout itself fails: no app styles or providers are available.
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en-IN">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f4efe3", color: "#14213d", padding: "3rem 1rem" }}>
        <main style={{ maxWidth: 560, margin: "0 auto" }}>
          <h1>PUJA Travels couldn&apos;t load</h1>
          <p>Something went wrong while loading the app. Try again, or come back in a minute.</p>
          <button type="button" onClick={reset} style={{ padding: "0.6rem 1.2rem", fontSize: "1rem", cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
