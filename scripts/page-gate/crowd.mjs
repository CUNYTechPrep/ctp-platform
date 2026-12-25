// A whole class opening one page at the same moment. Every request holds its
// own database connections, and Postgres (100, locally and in CI) runs out when
// each one takes too many. Then some people get an error page.

/** Two sections' worth of people, all as the seeded fellow. `heading` is on the page when it's the real one. */
export const CROWD = { route: "/homework/week/[week]/[slug]", path: "/homework/week/2/coat-check", heading: "Coat check", viewer: "fellow", size: 45 };

/** What a person gets when the status is fine and the problem isn't there: a page can still fail after its status is sent. */
export const NO_PROBLEM = "a page without the problem";

/** Everyone has to get the page. Says how many got what instead. */
export function judgeCrowd(answers) {
  const others = new Map();
  for (const answer of answers) if (answer !== 200) others.set(answer, (others.get(answer) ?? 0) + 1);
  const reasons = [...others].map(([answer, count]) => `${count} of ${answers.length} people got ${typeof answer === "number" ? `HTTP ${answer}` : answer}`);
  return { ok: reasons.length === 0, reasons };
}

/** Opens the page `size` times at once. An answer is a status, or what went wrong. */
export function openAtOnce(url, { size, cookie, heading, fetchPage = fetch }) {
  return Promise.all(
    Array.from({ length: size }, async () => {
      try {
        const response = await fetchPage(url, { headers: { cookie }, redirect: "manual", signal: AbortSignal.timeout(60_000) });
        const html = await response.text();
        return response.status === 200 && !html.includes(`>${heading}</h1>`) ? NO_PROBLEM : response.status;
      } catch (error) {
        return error.cause?.code ?? error.name;
      }
    }),
  );
}
