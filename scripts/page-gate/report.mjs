// Formats the gate's results as text (for the console and page-gate-report/report.txt)
// and JSON (page-gate-report/report.json).

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { VIEWERS, COMBOS } from "./config.mjs";

const VIEWER_LABEL = Object.fromEntries(VIEWERS.map((v) => [v.id, v.label]));

function resultWord(result) {
  if (result.skipped) return "SKIP";
  return result.ok ? "PASS" : "FAIL";
}

function table(headers, rows) {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  const line = (cells) => cells.map((c, i) => String(c).padEnd(widths[i])).join("  ").trimEnd();
  return [line(headers), line(widths.map((w) => "-".repeat(w))), ...rows.map(line)].join("\n");
}

export function summarize(results) {
  const counts = { total: results.length, passed: 0, failed: 0, skipped: 0 };
  for (const r of results) {
    if (r.skipped) counts.skipped++;
    else if (r.ok) counts.passed++;
    else counts.failed++;
  }
  return counts;
}

/** The report as text. `meta` carries timing and the number of routes and viewers. */
export function formatReport(results, meta) {
  const counts = summarize(results);
  const pages = results.filter((r) => r.kind === "page");
  const apis = results.filter((r) => r.kind === "api");
  const out = [];
  out.push(
    `Page-error gate: ${meta.pageRoutes} page routes, ${meta.apiRoutes} route handlers, ${VIEWERS.length} viewers, ` +
      `${counts.total} checks (${counts.passed} passed, ${counts.failed} failed, ${counts.skipped} skipped) in ${(meta.elapsedMs / 1000).toFixed(1)} s`,
  );

  if (pages.length) {
    out.push("", "PAGES (route x viewer x viewport/theme)");
    out.push(
      table(
        ["ROUTE", "VARIANT", "VIEWER", "VIEWPORT/THEME", "RESULT"],
        pages.map((r) => [r.route, r.name, VIEWER_LABEL[r.viewer], r.combo, resultWord(r)]),
      ),
    );
  }
  if (apis.length) {
    out.push("", "ROUTE HANDLERS (status codes)");
    out.push(
      table(
        ["METHOD", "PATH", "VIEWER", "RESULT"],
        apis.map((r) => [r.method, r.path, VIEWER_LABEL[r.viewer], resultWord(r)]),
      ),
    );
  }

  const crowds = results.filter((r) => r.kind === "crowd");
  if (crowds.length) {
    out.push("", "A WHOLE CLASS AT ONCE");
    out.push(table(["PATH", "PEOPLE", "RESULT"], crowds.map((r) => [r.path, r.size, resultWord(r)])));
  }

  const failures = results.filter((r) => !r.ok && !r.skipped);
  if (failures.length) {
    out.push("", "FAILURES");
    for (const r of failures) {
      const where =
        r.kind === "page"
          ? `${r.route} [${r.name}] viewer=${r.viewer} ${r.combo} ${r.path}`
          : r.kind === "cleanup"
            ? "gate test sessions (cleanup)"
            : r.kind === "crowd"
              ? `${r.path} opened by ${r.size} people at once`
              : `${r.method} ${r.path} viewer=${r.viewer}`;
      out.push(`  FAIL ${where}`);
      for (const reason of r.reasons) out.push(`       - ${reason}`);
      if (r.screenshot) out.push(`       screenshot: ${r.screenshot}`);
    }
  }
  const skips = results.filter((r) => r.skipped);
  if (skips.length) {
    out.push("", "SKIPPED (not checked, with reason)");
    for (const r of skips) out.push(`  SKIP ${r.kind === "page" ? r.route : `${r.method} ${r.path}`} viewer=${r.viewer}: ${r.reason}`);
  }
  out.push(
    "",
    !failures.length
      ? "PAGE GATE PASSED."
      : failures.every((r) => r.kind === "cleanup")
        ? "PAGE GATE FAILED: the gate could not delete its test sessions (see FAILURES)."
        : `PAGE GATE FAILED: ${failures.length} failing check(s). Fix the pages above or update their expectations.`,
  );
  return out.join("\n");
}

export function writeReport(reportDir, results, meta) {
  mkdirSync(reportDir, { recursive: true });
  const text = formatReport(results, meta);
  writeFileSync(join(reportDir, "report.txt"), `${text}\n`);
  writeFileSync(join(reportDir, "report.json"), `${JSON.stringify({ meta, viewers: VIEWERS, viewports: COMBOS, results }, null, 2)}\n`);
  return text;
}
