// Checks WCAG 2.x contrast for the CTP colour tokens in app/globals.css.
// Reads the oklch() values from the :root and .dark blocks, converts them to
// sRGB and prints the ratio for each text-on-background pair.
// Exits 1 if any text pair is below 4.5:1 (WCAG AA for normal text).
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
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*oklch\(([^)]*)\)\s*;/g)) {
    vars[m[1]] = m[2];
  }
  return vars;
}

// oklch(L C H) or oklch(L C H / alpha). Alpha values are not checked.
function oklchToLinearRgb(spec) {
  const [main] = spec.split("/");
  const [Ls, Cs, Hs] = main.trim().split(/\s+/);
  const L = Ls.endsWith("%") ? parseFloat(Ls) / 100 : parseFloat(Ls);
  const C = parseFloat(Cs);
  const h = (parseFloat(Hs) * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => Math.min(1, Math.max(0, v)));
}

function luminance(spec) {
  const [r, g, b] = oklchToLinearRgb(spec);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(fgSpec, bgSpec) {
  const a = luminance(fgSpec);
  const b = luminance(bgSpec);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

const roles = ["fellow", "mentor", "alumni", "staff", "recruiter", "epl-partner", "guest"];

// [foreground token, background token]. Every pair is text on a surface.
const pairs = [
  ["foreground", "background"],
  ["foreground", "card"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["muted-foreground", "background"],
  ["muted-foreground", "muted"],
  ["secondary-foreground", "secondary"],
  ["accent-foreground", "accent"],
  ["primary", "background"],
  ["primary-foreground", "primary"],
  ["highlight-foreground", "highlight"],
  ["destructive", "background"],
  ["destructive-foreground", "destructive"],
  ["success", "background"],
  ["success-foreground", "success"],
  ["warning-foreground", "warning"],
  ["info", "background"],
  ["info-foreground", "info"],
  ...roles.flatMap((r) => [
    [`role-${r}-foreground`, `role-${r}`],
  ]),
];

const MIN = 4.5;
let failures = 0;
for (const mode of [":root", ".dark"]) {
  const vars = block(mode);
  console.log(`\n${mode === ":root" ? "Light" : "Dark"} mode (min ${MIN}:1 for text)`);
  for (const [fg, bg] of pairs) {
    if (!vars[fg] || !vars[bg]) {
      console.log(`  MISSING ${fg} or ${bg}`);
      failures++;
      continue;
    }
    const r = ratio(vars[fg], vars[bg]);
    const ok = r >= MIN;
    if (!ok) failures++;
    console.log(`  ${ok ? "ok  " : "FAIL"} ${fg.padEnd(28)} on ${bg.padEnd(20)} ${r.toFixed(2)}:1`);
  }
}

if (failures > 0) {
  console.error(`\n${failures} pair(s) below ${MIN}:1 or missing`);
  process.exit(1);
}
console.log("\nAll text pairs meet WCAG AA.");
