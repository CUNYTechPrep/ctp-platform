// A fellow's homework from start to end, in a real browser: the code box, the
// runner in its locked frame, saving, coming back, and turning it in.

import { readFileSync } from "node:fs";

/** The solution of a made-up example. */
export const CODE = readFileSync(new URL("../../examples/homework/spring-2027/week-02/01-coat-check/staff/solution.ts", import.meta.url), "utf8");
/** All of it, however a page breaks and indents the lines. */
export const ALL_OF_IT = new RegExp(CODE.trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"));

export async function doHomework(tab) {
  const box = tab.getByRole("textbox", { name: "Your code" });
  await tab.getByText("Saves as you go").waitFor();
  // The box opens in the language they used last.
  await tab.getByRole("button", { name: "TypeScript", exact: true }).click();
  await box.press("ControlOrMeta+a");
  await tab.keyboard.insertText(CODE);
  await tab.getByRole("button", { name: "Run tests" }).click();
  await tab.getByText("3 of 3 tests pass.").waitFor();
  await tab.getByText("Saved", { exact: true }).waitFor();

  // The badge comes from the server, after the first save. Past the due date it says so from the start.
  await tab.getByText(/^(Started|Past due)$/).first().waitFor();
  await tab.reload();
  await box.filter({ hasText: ALL_OF_IT }).waitFor();
  await tab.getByRole("button", { name: "Turn in", exact: true }).click();
  const turnedIn = tab.getByText(/^Turned in /).filter({ visible: true }).first();
  // A database is past the due date within a week of its seed, and then the page asks first.
  const late = tab.getByRole("button", { name: "Turn it in", exact: true });
  await turnedIn.or(late).first().waitFor();
  if (await late.isVisible()) await late.click();
  await turnedIn.waitFor();
}
