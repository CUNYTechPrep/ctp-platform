// pnpm github:practice (practice-github.ts): serves the made-up repos of the local database on this computer.

import "dotenv/config";
import { createServer } from "node:http";

import { createNodeClient } from "../../lib/db-node";
import { practiceGitHub, type PracticeRepo } from "./practice-github";

const PORT = 8799;
const url = process.env.DATABASE_URL ?? "";
const parsed = URL.canParse(url) ? new URL(url) : null;
// ?host= in the address would win over the host in front.
if (!parsed || !["localhost", "127.0.0.1"].includes(parsed.hostname) || parsed.searchParams.has("host") || parsed.searchParams.has("hostaddr")) throw new Error("This only works with a database on this computer.");
const db = createNodeClient(url);
const [rows, accounts] = [await db.gitHubRepo.findMany({ where: { installationId: "made-up" }, include: { issues: true, milestones: true } }), await db.account.findMany({ where: { providerId: "github" }, select: { accountId: true, user: { select: { githubLogin: true } } } })];
const blocks = await db.gitHubBlock.findMany();
await db.$disconnect();
const people = accounts.map(({ accountId, user }) => ({ id: accountId, login: user.githubLogin ?? accountId }));
const idOf = (repoId: string, number: number) => (rows.findIndex(({ id }) => id === repoId) + 1) * 10_000 + number;
const repos = rows.map(({ id, fullName, private: isPrivate, issues, milestones }): PracticeRepo => ({
  id, name: fullName, private: isPrivate === true, members: null,
  labels: [...new Set(["type: feature", ...issues.flatMap(({ labels }) => labels)])],
  milestones: milestones.map(({ number, week }) => ({ number, title: week === null ? "Later" : `Week ${week}`, state: "open" })),
  issues: issues.map((issue) => ({ id: idOf(id, issue.number), number: issue.number, title: issue.title, body: "", state: issue.closedAt ? "closed" : "open", state_reason: null, labels: issue.labels, milestone: issue.milestone, assignees: people.filter((person) => issue.assigneeIds.includes(person.id)), blockedBy: blocks.filter((one) => one.repoId === id && one.number === issue.number).map((one) => idOf(one.byRepoId, one.byNumber)), pull: issue.pull, user: { id: issue.authorId ?? "someone", login: "someone" } })),
}));
const { fetcher } = practiceGitHub(repos, people);
createServer((request, response) => {
  const parts: Buffer[] = [];
  request.on("data", (part: Buffer) => parts.push(part));
  request.on("end", () => {
    const body = Buffer.concat(parts).toString();
    void fetcher(`http://localhost${request.url}`, { method: request.method, headers: { authorization: request.headers.authorization ?? "" }, ...(body && { body }) }).then(async (answer) => {
      console.log(request.method, request.url, answer.status);
      response.writeHead(answer.status, { "content-type": "application/json" }).end(await answer.text());
    });
  });
}).listen(PORT, "127.0.0.1", () => console.log(`A practice GitHub is on this computer, with ${repos.map(({ name }) => name).join(", ")}.\n\nPut this in .dev.vars, once, and start the site again:\n\nGITHUB_APP_URL=http://localhost:${PORT}\n`));
