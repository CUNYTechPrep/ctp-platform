// Decides whether a PR with protected code may go on (docs/protected-code.md).

/**
 * @param findings What compare() found.
 * @param pull `author`, `sha` (the version that was compared), and `isBranchHere` (not from a fork).
 * @param reviews From GitHub, oldest first: `user`, `state`, `sha` (the version they looked at).
 * @param pushes From GitHub, newest first: `actor` and `after`, back to when the branch was made. Null when that's not known.
 * @param reviewers Who can say yes.
 */
export function decide({ findings, pull, reviews, pushes, reviewers }) {
  if (findings.length === 0) return "clear";

  // A comment takes nothing back. The newest of the others is what someone thinks now.
  const newest = new Map();
  for (const { user, state, sha } of reviews) if (["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(state)) newest.set(user, { state, sha });
  const others = reviewers.filter((name) => name !== pull.author);
  if (others.some((name) => newest.get(name)?.state === "APPROVED" && newest.get(name).sha === pull.sha)) return "approved";

  if (!reviewers.includes(pull.author) || !pull.isBranchHere) return "waiting";
  // Anyone with write access can push to this branch, and the author stays the same.
  const isOwn = pushes?.some(({ after }) => after === pull.sha) && pushes.every(({ actor }) => reviewers.includes(actor));
  if (isOwn) return "own";
  if (others.length > 0) return "waiting";
  return pushes === null ? "unknown" : "mixed";
}
