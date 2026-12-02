// Renders the app icon and the menu bar template icon from the logo's
// vector source (the lime in docs/design), then `tauri icon` makes the
// platform sizes. Run after changing either: node scripts/icons.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";

const wedge = "M16 12.8L12.27 6.29A10.4 10.4 0 0 1 19.73 6.29Z";
const wedges = (fill, highlight) =>
  [0, 60, 120, 180, 240, 300]
    .map(
      (deg) =>
        `<path d="${wedge}" transform="rotate(${deg} 16 16)" fill="${deg === 60 && highlight ? highlight : fill}" stroke="${deg === 60 && highlight ? highlight : fill}" stroke-width="1.6" stroke-linejoin="round"/>`,
    )
    .join("");

// The app icon: the lime on a rounded square, inside Apple's 1024 grid
// (824 px body, 100 px margin for the shadow).
const app = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <filter id="s" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#000" flood-opacity="0.18"/>
    </filter>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#F6F4EC"/>
    </linearGradient>
  </defs>
  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#bg)" filter="url(#s)"/>
  <g transform="translate(160 160) scale(22)">
    <circle cx="16" cy="16" r="14.2" fill="#FDFCF7" stroke="#5E8C3F" stroke-width="1.5"/>
    ${wedges("#9DBB6B", "#A6D930")}
  </g>
</svg>`;

// The menu bar icon: black on transparent; macOS tints template images.
const tray = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">
  <circle cx="16" cy="16" r="14" fill="none" stroke="#000" stroke-width="2.6"/>
  ${wedges("#000")}
</svg>`;

const render = (svg, width) => new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();

mkdirSync(".tmp", { recursive: true });
writeFileSync(".tmp/app-icon.png", render(app, 1024));
writeFileSync("src-tauri/icons/tray-template.png", render(tray(22), 22));
writeFileSync("src-tauri/icons/tray-template@2x.png", render(tray(44), 44));
execFileSync("npx", ["tauri", "icon", ".tmp/app-icon.png", "-o", "src-tauri/icons"], { stdio: "inherit" });

// macOS only (and Linux for development): drop the other platforms' sizes.
import { rmSync, readdirSync } from "node:fs";
for (const f of readdirSync("src-tauri/icons")) {
  if (/^(android|ios|Square|StoreLogo|icon\.ico)/.test(f)) rmSync(`src-tauri/icons/${f}`, { recursive: true });
}
