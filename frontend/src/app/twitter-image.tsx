import { ImageResponse } from "next/og";

export const alt = "Safarnama — plan a trip and watch it unfold on a 3D globe";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#f6f1e9", color: "#1f2a2c" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34, fontWeight: 700 }}>
          <div style={{ width: 22, height: 22, borderRadius: 11, background: "#c2532f" }} />
          Safarnama
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>Your trip, told on a living globe.</div>
          <div style={{ fontSize: 32, color: "#4f5b5c" }}>Free AI trip planner · day-by-day plans · real places · budgets that add up</div>
        </div>
        <div style={{ display: "flex", height: 10, borderRadius: 5, background: "linear-gradient(90deg, #c2532f, #b5761a)" }} />
      </div>
    ),
    size,
  );
}
