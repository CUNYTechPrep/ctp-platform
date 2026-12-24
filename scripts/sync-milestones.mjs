#!/usr/bin/env node
// Creates one milestone per class week, and fixes their due dates when a class
// moves (docs/tpm-brief.md). Run by hand from the Milestones workflow:
//   GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/sync-milestones.mjs [--dry-run]
// Never closes or deletes a milestone, and leaves other milestones alone.

import { CLASSES } from "./tpm-brief/calendar.mjs";
import { planMilestones } from "./tpm-brief/milestones.mjs";

const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_API_URL: base = "https://api.github.com" } = process.env;
const dryRun = process.argv.includes("--dry-run");
if (!token || !repo) {
  console.error("Set GITHUB_TOKEN and GITHUB_REPOSITORY (owner/repo).");
  process.exit(2);
}

const api = async (path, init = {}) => {
  const response = await fetch(`${base}/repos/${repo}${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  });
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${path} failed: ${response.status}`);
  return response.json();
};

const existing = [];
for (let page = 1; ; page += 1) {
  const batch = await api(`/milestones?state=all&per_page=100&page=${page}`);
  existing.push(...batch);
  if (batch.length < 100) break;
}

const plan = planMilestones(CLASSES, existing);
console.log(`milestones: ${plan.create.length} to create, ${plan.update.length} to update${dryRun ? " (dry run)" : ""}`);
for (const milestone of plan.create) {
  if (!dryRun) await api("/milestones", { method: "POST", body: JSON.stringify(milestone) });
  console.log(`${dryRun ? "would create" : "created"} ${milestone.title}, due ${milestone.due_on.slice(0, 10)}`);
}
for (const { number, title, due_on } of plan.update) {
  if (!dryRun) await api(`/milestones/${number}`, { method: "PATCH", body: JSON.stringify({ due_on }) });
  console.log(`${dryRun ? "would move" : "moved"} ${title} to ${due_on.slice(0, 10)}`);
}
if (plan.twice.length > 0) {
  console.error(`More than one milestone for Week ${plan.twice.join(", Week ")}, so those were left alone. Move the issues to one, delete the other, and run this again.`);
  process.exit(1);
}
