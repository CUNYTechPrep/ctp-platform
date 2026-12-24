// What each open pull request is waiting on: CodeRabbit's comments, other
// people's, a first review, or another look after new commits. Pure, so it is
// unit tested. It counts comments and never keeps who wrote them.

const CODERABBIT = "coderabbitai";

/** One page of open pull requests, with what's needed to place them with a team. */
export const PULL_REQUESTS_QUERY = `query ($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 25, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title url isDraft headRefOid reviewDecision
        author { login }
        labels(first: 20) { nodes { name } }
        closingIssuesReferences(first: 25) {
          nodes { labels(first: 20) { nodes { name } } parent { labels(first: 20) { nodes { name } } } }
        }
        reviews(last: 100) { pageInfo { hasPreviousPage } nodes { state author { login } commit { oid } } }
        reviewThreads(first: 100) { pageInfo { hasNextPage } nodes { isResolved comments(first: 1) { nodes { body author { __typename login } } } } }
        comments(last: 100) { pageInfo { hasPreviousPage } nodes { createdAt author { __typename login } } }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      }
    }
  }
}`;

/** The bold line CodeRabbit opens a comment with, and how serious it says it is. */
export function codeRabbitHeadline(body) {
  const serious = /<\/picture>\s*(Critical|Major)\*\*/.test(body);
  const headline = /^\*\*([^*<\n][^\n]*)\*\*\s*$/m.exec(body)?.[1] ?? "";
  return { serious, headline: headline.replace(/[`*]/g, "").slice(0, 140) };
}

/**
 * @typedef {{ number: number, title: string, url: string, draft: boolean, labels: string[], fromCodeRabbit: number, serious: number, headlines: string[], fromPeople: number, threadsCut: boolean, commentTimes: string[], reviewed: boolean, revised: boolean, approved: boolean, changesRequested: boolean, failing: boolean }} PullRequest
 * @returns {PullRequest[]}
 */
export function toPullRequests(nodes) {
  return nodes.map((node) => {
    const isAuthor = (person) => Boolean(person) && person.login === node.author?.login;
    const issues = node.closingIssuesReferences.nodes;
    const labels = [node, ...issues, ...issues.map((issue) => issue.parent).filter(Boolean)].flatMap((item) => item.labels.nodes.map((label) => label.name.toLowerCase()));
    const open = node.reviewThreads.nodes.filter((thread) => !thread.isResolved).flatMap((thread) => thread.comments.nodes);
    const rabbit = open.filter((comment) => comment.author?.login === CODERABBIT).map((comment) => codeRabbitHeadline(comment.body));
    // An author's own replies are saved as reviews too, and they aren't a review of the work.
    const reviews = node.reviews.nodes.filter((review) => !isAuthor(review.author) && review.state !== "PENDING");
    return {
      number: node.number,
      title: node.title,
      url: node.url,
      draft: node.isDraft,
      labels: [...new Set(labels)],
      fromCodeRabbit: rabbit.length,
      serious: rabbit.filter((comment) => comment.serious).length,
      headlines: rabbit.map((comment) => comment.headline).filter(Boolean),
      fromPeople: open.filter((comment) => comment.author?.__typename !== "Bot" && !isAuthor(comment.author)).length,
      // Past the first 100 threads, the counts are only a start.
      threadsCut: node.reviewThreads.pageInfo.hasNextPage,
      commentTimes: node.comments.nodes.filter((comment) => comment.author?.__typename !== "Bot" && !isAuthor(comment.author)).map((comment) => comment.createdAt),
      reviewed: reviews.length > 0 || node.reviews.pageInfo.hasPreviousPage,
      revised: reviews.length > 0 && reviews.at(-1).commit?.oid !== node.headRefOid,
      approved: node.reviewDecision === "APPROVED",
      changesRequested: node.reviewDecision === "CHANGES_REQUESTED",
      failing: ["FAILURE", "ERROR"].includes(node.commits.nodes[0]?.commit.statusCheckRollup?.state),
    };
  });
}

/** Most open comments first, serious ones before the rest. */
const byNeed = (a, b) => b.serious - a.serious || b.fromCodeRabbit + b.fromPeople - (a.fromCodeRabbit + a.fromPeople) || a.number - b.number;

/**
 * A team's open pull requests: its module label on the pull request, on an issue
 * it closes, or on the feature that issue is part of.
 * @param {{ labels: string[] }} team @param {PullRequest[]} pullRequests @param {(time: string) => boolean} isRecent
 */
export function teamPullRequests(team, pullRequests, isRecent) {
  return pullRequests
    .filter((pull) => pull.labels.some((label) => team.labels.includes(label)))
    .map(({ commentTimes, ...pull }) => ({ ...pull, newComments: commentTimes.filter(isRecent).length }))
    .sort(byNeed);
}
