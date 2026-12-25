// A whole class opening one page at the same moment. Every request holds its
// own database connections, so this fails when one page view takes so many that
// Postgres (100 connections, locally and in CI) runs out.

/** Two sections' worth of people, all as the seeded fellow. */
export const CROWD = { route: "/homework/week/[week]/[slug]", path: "/homework/week/2/coat-check", viewer: "fellow", size: 45 };

/** Everyone has to get the page. Says how many got what instead. */
export function judgeCrowd(answers) {
  const others = new Map();
  for (const answer of answers) if (answer !== 200) others.set(answer, (others.get(answer) ?? 0) + 1);
  const reasons = [...others].map(([answer, count]) => `${count} of ${answers.length} people got ${typeof answer === "number" ? `HTTP ${answer}` : answer} instead of the page`);
  return { ok: reasons.length === 0, reasons };
}

/** Opens the page `size` times at once. An answer is a status, or what went wrong. */
export function openAtOnce(url, { size, cookie, fetchPage = fetch }) {
  return Promise.all(
    Array.from({ length: size }, async () => {
      try {
        const response = await fetchPage(url, { headers: { cookie }, redirect: "manual", signal: AbortSignal.timeout(60_000) });
        await response.arrayBuffer();
        return response.status;
      } catch (error) {
        return error.cause?.code ?? error.name;
      }
    }),
  );
}
