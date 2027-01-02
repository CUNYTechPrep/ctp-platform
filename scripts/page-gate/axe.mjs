// The accessibility check of the page-error gate: axe on the whole page, as the
// stories run it on each part (.storybook/preview.tsx). What only shows on a
// whole page is found here: headings that skip a level, two things with one id,
// landmarks, and a colour on a background that a story doesn't have.

import axe from "axe-core";

/** Which colours are right is all that differs in the dark. */
const ONLY_COLORS = { type: "rule", values: ["color-contrast", "link-in-text-block"] };
/** Enough of each problem to find it. */
const MOST_PLACES = 3;

const run = (tab, runOnly) =>
  tab.evaluate(
    async ({ runOnly, most }) => {
      // A frame is a page of its own, like the one that runs a fellow's code.
      const { violations } = await globalThis.axe.run(document, { iframes: false, resultTypes: ["violations"], ...(runOnly ? { runOnly } : {}) });
      return violations.map(({ id, help, nodes }) => ({ id, help, count: nodes.length, places: nodes.slice(0, most).map(({ target, html, any }) => ({ target: target.flat().join(" "), html: html.slice(0, 160), why: any[0]?.message ?? "" })) }));
    },
    { runOnly, most: MOST_PLACES },
  );

/** Changes the theme the way the computer's setting does. */
async function setTheme(tab, scheme) {
  await tab.emulateMedia({ colorScheme: scheme });
  await tab.waitForFunction((dark) => document.documentElement.classList.contains("dark") === dark, scheme === "dark");
}

/** Every problem on an open page: all of axe in the light, and the colours once more in the dark. `scheme` is the one it was opened in, and has again afterwards. */
export async function findProblems(tab, scheme) {
  // Before the theme changes, because afterwards the gate can't tell that it opened in the wrong one.
  const opened = await tab.evaluate(() => (document.documentElement.classList.contains("dark") ? "dark" : "light"));
  if (opened !== scheme) throw new Error(`theme not applied: it opened in the ${opened}, and should be in the ${scheme}`);
  await tab.evaluate(axe.source);
  await setTheme(tab, "light");
  const light = await run(tab);
  await setTheme(tab, "dark");
  const dark = await run(tab, ONLY_COLORS);
  await setTheme(tab, scheme);
  return [...light.map((problem) => ({ ...problem, scheme: "light" })), ...dark.map((problem) => ({ ...problem, scheme: "dark" }))];
}

/** One reason for each problem. */
export const axeReasons = (problems) =>
  problems.map(({ id, help, count, places, scheme }) => `accessibility (${id}${scheme === "dark" ? ", in the dark" : ""}): ${help}, ${count} ${count === 1 ? "place" : "places"}: ${places.map(({ target, html, why }) => `${target} ${html}${why ? ` (${why})` : ""}`).join(" | ")}`);
