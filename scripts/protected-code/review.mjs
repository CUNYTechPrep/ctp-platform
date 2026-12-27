// Decides whether a PR with protected code may go on (docs/protected-code.md).

/**
 * @param findings What compare() found.
 * @param pull `author`, `sha` (the version that was compared), and `isBranchHere` (not from a fork).
 * @param reviews From GitHub, oldest first: `user`, `state`, `sha` (the version they looked at) and `at`.
 * @param moved The last time the PR got another branch to merge into: `actor` and `at`. Null when it never did.
 * @param pushes From GitHub, newest first: `actor` and `after`, back to when the branch was made. Null when that's not known.
 * @param reviewers Who can say yes.
 */
export function decide({ findings, pull, reviews, moved, pushes, reviewers }) {
  if (findings.length === 0) return "clear";

  // A comment takes nothing back. The newest of the others is what someone thinks now.
  const newest = new Map();
  for (const { user, state, sha, at } of reviews) if (["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(state)) newest.set(user, { state, sha, at });
  const others = reviewers.filter((name) => name !== pull.author);
  // An approval is for this version, and for the branch it goes into now. Another one has other code in the difference.
  const counts = ({ state, sha, at }) => state === "APPROVED" && sha === pull.sha && (moved === null || Date.parse(at) > Date.parse(moved.at));
  if (others.some((name) => newest.has(name) && counts(newest.get(name)))) return "approved";

  if (!reviewers.includes(pull.author) || !pull.isBranchHere) return "waiting";
  // Anyone with write access can push to this branch, and the author stays the same.
  const isOwn = pushes?.some(({ after }) => after === pull.sha) && pushes.every(({ actor }) => reviewers.includes(actor));
  const isMovedByOthers = moved !== null && !reviewers.includes(moved.actor);
  if (isOwn && !isMovedByOthers) return "own";
  if (others.length > 0) return "waiting";
  if (isOwn) return "moved";
  return pushes === null ? "unknown" : "mixed";
}
