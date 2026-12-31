// Checks WCAG 2.x contrast for the CTP colour tokens in app/globals.css.
// Reads the hex and oklch() values from the :root and .dark blocks, converts them to
// sRGB and prints the ratio for each pair. Text pairs must reach 4.5:1 (WCAG AA
// for normal text); non-text pairs such as input borders must reach 3:1 (WCAG
// 1.4.11). Translucent colours are composited over their background first.
// Exits 1 if any pair is below its minimum or missing.
//
// Usage: node scripts/check-contrast.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "..", "app", "globals.css"), "utf8");

function block(selector) {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`block ${selector} not found`);
  const end = css.indexOf("}", start);
  const body = css.slice(start, end);
  const vars = {};
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*(?:oklch\(([^)]*)\)|(#[0-9a-f]{6}))\s*;/gi)) {
    vars[m[1]] = m[2] ?? m[3];
  }
  return vars;
}

// Parses "#rrggbb", "L C H" or "L C H / alpha" (alpha as a number or a percentage).
// Returns linear sRGB channels (clamped to gamut) and the alpha.
function parseColor(spec) {
  if (spec.startsWith("#")) return { rgb: [1, 3, 5].map((i) => decode(parseInt(spec.slice(i, i + 2), 16) / 255)), alpha: 1 };
  const [main, alphaPart] = spec.split("/");
  const [Ls, Cs, Hs] = main.trim().split(/\s+/);
  const L = Ls.endsWith("%") ? parseFloat(Ls) / 100 : parseFloat(Ls);
  const C = parseFloat(Cs);
  const h = (parseFloat(Hs) * Math.PI) / 180;
  const alpha =
    alphaPart === undefined
      ? 1
      : alphaPart.trim().endsWith("%")
        ? parseFloat(alphaPart) / 100
        : parseFloat(alphaPart);
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => Math.min(1, Math.max(0, v)));
  return { rgb, alpha };
}

// Browsers composite in gamma-encoded sRGB, so do the same here.
const encode = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const decode = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

// Linear sRGB of `spec` as drawn over the opaque colour `bgSpec`.
function resolve(spec, bgSpec) {
  const fg = parseColor(spec);
  if (fg.alpha >= 1) return fg.rgb;
  const bg = parseColor(bgSpec).rgb;
  return fg.rgb.map((c, i) => {
    const mixed = fg.alpha * encode(c) + (1 - fg.alpha) * encode(bg[i]);
    return decode(mixed);
  });
}

function luminance(rgb) {
  const [r, g, b] = rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(fgSpec, bgSpec) {
  const a = luminance(resolve(fgSpec, bgSpec));
  const b = luminance(parseColor(bgSpec).rgb);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

const roles = ["fellow", "mentor", "alumni", "staff", "epl-partner"];

// [foreground token, background token, minimum ratio]. Text pairs use 4.5:1.
const TEXT = 4.5;
const NON_TEXT = 3;
const pairs = [
  ["foreground", "background", TEXT],
  ["foreground", "card", TEXT],
  ["card-foreground", "card", TEXT],
  ["popover-foreground", "popover", TEXT],
  ["muted-foreground", "background", TEXT],
  ["muted-foreground", "muted", TEXT],
  ["muted-foreground", "card", TEXT],
  ["secondary-foreground", "secondary", TEXT],
  ["accent-foreground", "accent", TEXT],
  ["primary", "background", TEXT],
  ["primary-foreground", "primary", TEXT],
  ["primary-foreground", "primary-hover", TEXT],
  ["primary", "card", TEXT],
  ["primary", "muted", TEXT],
  ["link", "background", TEXT],
  ["link", "card", TEXT],
  ["link", "muted", TEXT],
  ["foreground", "sidebar", TEXT],
  ["highlight-foreground", "highlight", TEXT],
  ["destructive", "background", TEXT],
  ["destructive", "card", TEXT],
  ["destructive-foreground", "destructive", TEXT],
  ["success", "background", TEXT],
  ["success", "card", TEXT],
  ["success-foreground", "success", TEXT],
  ["warning-foreground", "warning", TEXT],
  ["info", "background", TEXT],
  ["info", "card", TEXT],
  ["info-foreground", "info", TEXT],
  ["attention", "background", TEXT],
  ["attention", "card", TEXT],
  ["attention", "muted", TEXT],
  ...roles.map((r) => [`role-${r}-foreground`, `role-${r}`, TEXT]),
  // Input borders (Input, Textarea, SelectTrigger) against their surfaces.
  ["input", "background", NON_TEXT],
  ["input", "card", NON_TEXT],
  ...[1, 2, 3, 4, 5].map((n) => [`chart-${n}`, "card", NON_TEXT]),
];

// The bar on top of a page. It has its own background in each theme, and always the dark theme's colours in it.
const onBar = [
  ["foreground", TEXT],
  ["muted-foreground", TEXT],
  ["primary", TEXT],
  ["attention", NON_TEXT],
  ["highlight", NON_TEXT],
  ["input", NON_TEXT],
];

let failures = 0;
for (const mode of [":root", ".dark"]) {
  const vars = block(mode);
  console.log(`\n${mode === ":root" ? "Light" : "Dark"} mode`);
  for (const [fg, bg, min] of pairs) {
    if (!vars[fg] || !vars[bg]) {
      console.log(`  MISSING ${fg} or ${bg}`);
      failures++;
      continue;
    }
    const r = ratio(vars[fg], vars[bg]);
    const ok = r >= min;
    if (!ok) failures++;
    console.log(`  ${ok ? "ok  " : "FAIL"} ${fg.padEnd(28)} on ${bg.padEnd(20)} ${r.toFixed(2)}:1 (min ${min}:1)`);
  }
}

for (const mode of [":root", ".dark"]) {
  const { bar } = block(mode);
  const vars = block(".dark");
  console.log(`\nOn the bar, ${mode === ":root" ? "light" : "dark"} mode`);
  for (const [fg, min] of onBar) {
    const r = bar && vars[fg] ? ratio(vars[fg], bar) : 0;
    if (r < min) failures++;
    console.log(`  ${r >= min ? "ok  " : "FAIL"} ${fg.padEnd(28)} on ${"bar".padEnd(20)} ${r.toFixed(2)}:1 (min ${min}:1)`);
  }
}

if (failures > 0) {
  console.error(`\n${failures} pair(s) below their minimum or missing`);
  process.exit(1);
}
console.log("\nAll text pairs meet WCAG AA and all input borders and chart colours meet 3:1.");
