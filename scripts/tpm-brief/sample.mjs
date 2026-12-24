// Made-up issues for trying the brief with no GitHub, no Slack and no key:
//   node scripts/tpm-brief.mjs --sample --today 2027-03-09
// The titles come from the starter issues. The state they're in is invented.

const feature = (number, module, title, week, closedAt = null) => ({
  number,
  title,
  html_url: `https://github.com/CUNYTechPrep/ctp-platform/issues/${number}`,
  state: closedAt ? "closed" : "open",
  state_reason: closedAt ? "completed" : null,
  closed_at: closedAt,
  milestone: week ? { title: `Week ${week}` } : null,
  labels: [{ name: "type: feature" }, { name: `module: ${module}` }],
});

const change = (number, event, week, at) => ({ event, created_at: at, issue: { number }, milestone: { title: `Week ${week}` } });

export const SAMPLE_ISSUES = [
  feature(101, "admin", "Staff overview of fellows, events and teams", 9),
  feature(102, "admin", "Reporting API with survey completion", 9),
  feature(103, "admin", "All-hands scheduling", 10),
  feature(104, "showcase", "Public read API that returns only chosen fields", 5),
  feature(105, "showcase", "Team project page", 8),
  feature(106, "recruiters", "Search and filter", 6),
  feature(107, "partners", "Lab partner invite and sign-in", 6),
  feature(108, "github", "Fellows link their GitHub account", 7),
  feature(109, "partners", "Lab partner team view", null),
  feature(110, "events", "Events table with attendance on the profile", 5, "2027-03-06T21:05:00Z"),
  feature(111, "events", "Event list and check-in page", 8),
  feature(112, "notifications", "Notification settings page", 6),
  feature(113, "matching", "Staff API to create teams and change members", 4, "2027-02-26T22:10:00Z"),
  feature(114, "matching", "Project teams page", 5, "2027-03-05T21:40:00Z"),
];

export const SAMPLE_EVENTS = [
  change(111, "milestoned", 8, "2027-03-08T18:00:00Z"),
  change(111, "demilestoned", 6, "2027-03-08T18:00:00Z"),
  change(108, "milestoned", 7, "2027-02-12T01:30:00Z"),
];

const names = (labels) => ({ nodes: labels.map((name) => ({ name })) });
const byPerson = { __typename: "User", login: "someone" };
const byRabbit = { __typename: "Bot", login: "coderabbitai" };
const rabbitComment = (level, headline) => ({ isResolved: false, comments: { nodes: [{ author: byRabbit, body: `**<picture></picture> ${level}** · **Quick win**\n\n**${headline}**\n\nMore about it.` }] } });

/** A pull request the way GitHub's GraphQL API gives it. */
export const samplePullRequest = (number, title, extra = {}) => ({
  number,
  title,
  url: `https://github.com/CUNYTechPrep/ctp-platform/pull/${number}`,
  isDraft: false,
  headRefOid: "new",
  reviewDecision: null,
  author: { login: "the-author" },
  labels: names([]),
  closingIssuesReferences: { nodes: [] },
  reviews: { pageInfo: { hasPreviousPage: false }, nodes: [] },
  reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] },
  comments: { pageInfo: { hasPreviousPage: false }, nodes: [] },
  commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
  ...extra,
});

export const SAMPLE_PULL_REQUESTS = [
  samplePullRequest(131, "Add the check-in table and its API", {
    // The issue is a task under #111, and the module label is on the feature.
    closingIssuesReferences: { nodes: [{ labels: names(["type: chore"]), parent: { labels: names(["type: feature", "module: events"]) } }] },
    reviews: { pageInfo: { hasPreviousPage: false }, nodes: [{ state: "COMMENTED", author: { login: "coderabbitai" }, commit: { oid: "old" } }] },
    reviewThreads: {
      pageInfo: { hasNextPage: false },
      nodes: [
        rabbitComment("Major", "Check the role before writing attendance."),
        rabbitComment("Minor", "Handle an event with no end time."),
        { isResolved: true, comments: { nodes: [{ author: byRabbit, body: "" }] } },
        { isResolved: false, comments: { nodes: [{ author: byPerson, body: "Could this be one query?" }] } },
      ],
    },
  }),
  samplePullRequest(132, "Search people by campus", { labels: names(["module: recruiters"]) }),
];
