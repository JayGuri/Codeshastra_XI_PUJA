// Copies CesiumJS's prebuilt bundle and its static assets (workers, textures, widget CSS) into
// public/cesium so the globe is served from this app, not a CDN. Skips the copy when up to date.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const src = "node_modules/cesium/Build/Cesium";
const dst = "public/cesium";
const { version } = JSON.parse(readFileSync("node_modules/cesium/package.json", "utf8"));
const stamp = `${dst}/VERSION`;

if (existsSync(stamp) && readFileSync(stamp, "utf8") === version) process.exit(0);
rmSync(dst, { recursive: true, force: true });
for (const part of ["Cesium.js", "Workers", "ThirdParty", "Assets", "Widgets"]) cpSync(`${src}/${part}`, `${dst}/${part}`, { recursive: true });
writeFileSync(stamp, version);
console.log(`Copied CesiumJS ${version} to ${dst}`);
