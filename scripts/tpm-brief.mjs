#!/usr/bin/env node
// The TPM brief: what each platform team's plan says is done, late and next,
// and what its pull requests wait on (docs/tpm-brief.md). It prints the briefs, and posts them to Slack only with --post.
//
//   node scripts/tpm-brief.mjs --sample --today 2027-03-09    made-up issues, nothing to set up
//   GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/tpm-brief.mjs [--today YYYY-MM-DD] [--post]

import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { isBriefDay, isDay, newYorkDay, previousBrief } from "./tpm-brief/calendar.mjs";
import { teamFacts, toFeatures, toMoves } from "./tpm-brief/facts.mjs";
import { githubReader } from "./tpm-brief/github.mjs";
import { askHaiku, routerSettings } from "./tpm-brief/haiku.mjs";
import { slackMessage } from "./tpm-brief/message.mjs";
import { toPullRequests } from "./tpm-brief/pull-requests.mjs";
import { planAddress } from "./tpm-brief/plan-address.mjs";
import { SAMPLE_EVENTS, SAMPLE_ISSUES, SAMPLE_PULL_REQUESTS } from "./tpm-brief/sample.mjs";
import { postToSlack, threadsFrom, webhookFrom } from "./tpm-brief/slack.mjs";
import { TEAMS } from "./tpm-brief/teams.mjs";

const { values } = parseArgs({ options: { sample: { type: "boolean" }, post: { type: "boolean" }, today: { type: "string" } } });

const stop = (message) => {
  console.error(message);
  process.exit(2);
};

const today = values.today || newYorkDay();
if (!isDay(today)) stop("--today should look like 2027-03-09.");
if (values.sample && values.post) stop("--sample only prints. Made-up issues never go to Slack.");
if (values.post && today !== newYorkDay()) stop("--post only works for today, so an old brief can't go to Slack.");

const teams = TEAMS.filter((team) => isBriefDay(team.section, today));
if (teams.length === 0) {
  console.log(`No team gets a brief on ${today}.`);
  process.exit(0);
}

let webhook, threads, router, planUrl;
try {
  if (values.post) [webhook, threads] = [webhookFrom(process.env.TPM_BRIEF_SLACK_WEBHOOK), threadsFrom(process.env.TPM_BRIEF_THREADS)];
  router = routerSettings(process.env);
  planUrl = planAddress(process.env.PLATFORM_URL);
} catch (error) {
  stop(error.message);
}

// The plan matters more than the reviews, so a brief can go out without them.
const pullRequestsFrom = (github) =>
  github.openPullRequests().catch((error) => {
    console.warn(`No pull requests in these briefs. ${error.message}.`);
    return [];
  });
const read = async () => {
  if (values.sample) return [SAMPLE_ISSUES, SAMPLE_EVENTS, SAMPLE_PULL_REQUESTS];
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_API_URL: base, GITHUB_GRAPHQL_URL: graphql } = process.env;
  if (!token || !repo) stop("Set GITHUB_TOKEN and GITHUB_REPOSITORY (owner/repo), or use --sample.");
  const github = githubReader({ repo, token, base, graphql });
  const oldest = teams.map((team) => previousBrief(team.section, today)).filter(Boolean).sort()[0];
  return [await github.featureIssues(), oldest ? await github.eventsSince(oldest) : [], await pullRequestsFrom(github)];
};
const [issues, events, pulls] = await read();
const [features, moves, pullRequests] = [toFeatures(issues), events && toMoves(events), toPullRequests(pulls)];

if (!router) console.log("Haiku isn't set up, so these are in plain words.");
let failed = 0;
for (const team of teams) {
  const facts = teamFacts(team, { today, features, moves, pullRequests });
  // An empty board has nothing for Haiku to sum up.
  const answer = router && facts.total > 0 ? await askHaiku(facts, router) : null;
  if (answer?.problem) console.log(`${team.name}: plain words, because ${answer.problem}.`);
  const message = slackMessage(facts, answer?.words, planUrl);
  console.log(`\n${message}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${message}\n\`\`\`\n`);
  if (!values.post) continue;
  try {
    await postToSlack(webhook, message, threads[team.id]);
    console.log(`${team.name}: posted.`);
  } catch (error) {
    // The other teams still get theirs.
    failed += 1;
    console.error(`${team.name}: ${error.unknown ? "may have posted, so look in the channel first" : "not posted"}. ${error.message}.`);
  }
}

const strays = [...features, ...pullRequests].filter((item) => !item.labels.some((label) => label.startsWith("module: ")));
if (strays.length > 0) console.log(`No module label, so in no team's brief: ${strays.map((item) => `#${item.number}`).join(", ")}`);
if (!values.post) console.log("Nothing was posted.");
process.exit(failed > 0 ? 1 : 0);
