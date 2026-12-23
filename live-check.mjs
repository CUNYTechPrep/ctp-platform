import { githubReader } from "./scripts/tpm-brief/github.mjs";
import { teamPullRequests, toPullRequests } from "./scripts/tpm-brief/pull-requests.mjs";
import { waitingOn } from "./scripts/tpm-brief/message.mjs";
const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo } = process.env;
const pulls = toPullRequests(await githubReader({ repo, token }).openPullRequests());
const since = "2026-12-22T00:00:00Z";
for (const pull of teamPullRequests({ labels: ["x"] }, pulls.map((p) => ({ ...p, labels: ["x"] })), since)) console.log(`#${pull.number}: ${waitingOn(pull)} | ${pull.headlines.join(" / ")}`);
const events = await githubReader({ repo, token }).eventsSince("2026-12-21T00:00:00Z");
console.log("events", events.length);
