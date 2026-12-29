#!/usr/bin/env node
// Says on each PR what look.mjs found, asks for the review, and sets the "Protected code"
// status (docs/protected-code.md). It has a token that can write, so it installs nothing and
// never opens the PR's code. What a report says is only ever text.
//
//   REPORTS, SHA, GITHUB_TOKEN, GITHUB_REPOSITORY, and STATUS_TOKEN for the app's own

import { readFileSync } from "node:fs";
import { githubClient } from "./github.mjs";
import { readOwners } from "./owners.mjs";
import { decide } from "./review.mjs";
import { commentFor, MARK, statusFor } from "./words.mjs";

const { REPORTS, SHA, STATUS_TOKEN, GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_API_URL: base, GITHUB_SERVER_URL, GITHUB_RUN_ID } = process.env;
const github = githubClient({ repo, token, base });
const setStatus = (sha, status) => github.setStatus(sha, status, STATUS_TOKEN || token);
/** The same as in lib/team-badges/role-checks.ts. */
const SHARED_CODE = "shared code";
const run = `${GITHUB_SERVER_URL}/${repo}/actions/runs/${GITHUB_RUN_ID}`;

if (!REPORTS) {
  if (/^[0-9a-f]{40}$/.test(SHA ?? "")) await setStatus(SHA, { state: "error", description: "The check broke. Its run says why", url: run });
  console.error("look.mjs gave no report.");
  process.exit(1);
}

const { reviewers } = readOwners(readFileSync(".github/CODEOWNERS", "utf8"));
const who = reviewers.join(" or ");

for (const { number, sha, count, findings, sharesCode } of JSON.parse(REPORTS)) {
  const pull = await github.pull(number);
  if (pull.sha !== sha) {
    console.log(`#${number} has a newer version, which gets a run of its own.`);
    continue;
  }
  const [reviews, moved, comments, pushes] = await Promise.all([github.reviews(number), github.moved(number), github.comments(number), reviewers.includes(pull.author) && pull.isBranchHere ? github.pushes(pull.branch) : null]);
  const state = decide({ findings, pull, reviews, moved, pushes, reviewers });

  // The status first, and then a label for the Platform badge (docs/github-app.md). The rest is only there to read, and must not hold it up.
  const old = comments.find(({ isBot, body }) => isBot && body.startsWith(MARK));
  const status = statusFor(state, count, who);
  await setStatus(sha, { ...status, url: `${GITHUB_SERVER_URL}/${repo}/pull/${number}${old ? `#issuecomment-${old.id}` : ""}` });
  console.log(`#${number}: ${state}, ${status.description}`);

  if (sharesCode !== pull.labels.includes(SHARED_CODE)) await (sharesCode ? github.addLabel(number, SHARED_CODE) : github.removeLabel(number, SHARED_CODE)).catch((error) => console.warn(error.message));

  const words = commentFor({ state, findings, who, repo, sha });
  if (old) {
    if (old.body !== words) await github.changeComment(old.id, words);
  } else if (state !== "clear") await github.addComment(number, words);

  const toAsk = reviewers.filter((name) => name !== pull.author && !pull.asked.includes(name));
  // GitHub asks the owners of changed files by itself. When this fails, the comment still says who.
  if (state === "waiting" && toAsk.length > 0) await github.askForReview(number, toAsk).catch((error) => console.warn(error.message));
}
