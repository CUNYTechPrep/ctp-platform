import { errorResponse, jsonResponse } from "../api/respond";

const CODES = { 404: "not_found", 409: "conflict", 422: "validation" } as const;

/** The page as it is now, also when nothing was saved, so theirs can say what to do next. */
export function pageAnswer(result: { ok: true; page: object } | { ok: false; status: keyof typeof CODES; message: string; field?: string; page?: object }): Response {
  if (result.ok) return jsonResponse({ page: result.page });
  const { status, message, field, page } = result;
  return page ? jsonResponse({ error: CODES[status], message, ...(field && { field }), page }, status) : errorResponse(status, CODES[status], message);
}

export const otherPerson = () => errorResponse(401, "unauthenticated", "Someone else is signed in now. Reload the page.");
/** What's wrong with what they sent, in words that are for them. */
export const wrongBody = (issue: { code?: string; message: string } | undefined) =>
  errorResponse(422, "validation", issue && ["too_small", "too_big", "custom", "invalid_format"].includes(issue.code ?? "") ? issue.message : "That can't be saved. Reload the page and try again.");
