#!/usr/bin/env node
// Creates and updates the repo's labels from .github/labels.json
// (docs/github-workflow.md). Run by the Labels workflow on main:
//   GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/sync-labels.mjs [--dry-run]
// Never deletes a label.

import { readFileSync } from "node:fs";
import { planLabels } from "./labels/plan.mjs";

const token = process.env.GITHUB_TOKEN;
const repo = process.env.GITHUB_REPOSITORY;
const dryRun = process.argv.includes("--dry-run");
if (!token || !repo) {
  console.error("Set GITHUB_TOKEN and GITHUB_REPOSITORY (owner/repo).");
  process.exit(2);
}

const api = async (path, init = {}) => {
  const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  });
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${path} failed: ${response.status}`);
  return response.status === 204 ? null : response.json();
};

const existing = [];
for (let page = 1; ; page += 1) {
  const batch = await api(`/labels?per_page=100&page=${page}`);
  existing.push(...batch);
  if (batch.length < 100) break;
}

const { labels } = JSON.parse(readFileSync(new URL("../.github/labels.json", import.meta.url), "utf8"));
const plan = planLabels(labels, existing);
console.log(`labels: ${plan.create.length} to create, ${plan.update.length} to update${dryRun ? " (dry run)" : ""}`);

if (!dryRun) {
  for (const label of plan.create) {
    await api("/labels", { method: "POST", body: JSON.stringify(label) });
    console.log(`created ${label.name}`);
  }
  for (const { currentName, ...label } of plan.update) {
    await api(`/labels/${encodeURIComponent(currentName)}`, {
      method: "PATCH",
      body: JSON.stringify({ new_name: label.name, color: label.color, description: label.description }),
    });
    console.log(`updated ${label.name}`);
  }
}
