// A fellow's homework from start to end, in a real browser: the code box, the
// runner in its locked frame, saving, coming back, and turning it in.

import { readFileSync } from "node:fs";

/** The solution of a made-up example. */
export const CODE = readFileSync(new URL("../../examples/homework/spring-2027/week-02/01-coat-check/staff/solution.ts", import.meta.url), "utf8");
/** A piece of it that the starter code doesn't have. */
export const OWN_LINE = "rack.set(ticket, coat)";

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

  // The badge comes from the server, after the first save.
  await tab.getByText("Started", { exact: true }).waitFor();
  await tab.reload();
  await box.filter({ hasText: OWN_LINE }).waitFor();
  await tab.getByRole("button", { name: "Turn in", exact: true }).click();
  await tab.getByText(/^Turned in /).waitFor();
}
