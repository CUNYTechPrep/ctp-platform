import { expect, it } from "vitest";

import { askBeforeLeaving, opensAnotherPage } from "./ask-before-leaving";

const here = "https://ctp.example/homework/week/1/pets?tab=a";
const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
const link = { href: "https://ctp.example/homework", target: "", download: "" };

it("is another page when the click leaves this one in this tab", () => {
  expect(opensAnotherPage(click, link, here)).toBe(true);
  expect(opensAnotherPage(click, { ...link, href: "/homework/week/1/pets" }, here)).toBe(true);
});

it.each([
  ["a new tab with Ctrl", { ...click, ctrlKey: true }, link],
  ["a new tab with Command", { ...click, metaKey: true }, link],
  ["the middle button", { ...click, button: 1 }, link],
  ["a link that opens its own tab", click, { ...link, target: "_blank" }],
  ["a download", click, { ...link, download: "work.txt" }],
  ["a link that keeps what they typed", click, { ...link, href: "/homework/week/1/pets?tab=b", dataset: { keepsWork: "" } }],
  ["a place on this page", click, { ...link, href: `${here}#answer` }],
  ["another site, where the browser asks", click, { ...link, href: "https://github.com/example" }],
])("isn't for %s", (_, event, to) => expect(opensAnotherPage(event, to, here)).toBe(false));

it("asks before going back to another page, and not to one that has what they typed", () => {
  const navigation = new EventTarget();
  const browser = globalThis as { window?: unknown };
  browser.window = Object.assign(new EventTarget(), { navigation, location: { href: here } });
  const asked: string[] = [];
  const stay = (question: string) => {
    asked.push(question);
    return false;
  };
  const stop = askBeforeLeaving(() => true, stay, "Leave?", ({ pathname }) => pathname === "/homework/week/1/pets/next");
  const goBack = (url: string) => {
    const event = Object.assign(new Event("navigate", { cancelable: true }), { navigationType: "traverse", hashChange: false, destination: { url } });
    navigation.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(goBack("https://ctp.example/homework/week/1/pets/next")).toBe(false);
  expect(asked).toEqual([]);
  expect(goBack("https://ctp.example/homework")).toBe(true);
  expect(asked).toEqual(["Leave?"]);
  stop();
  delete browser.window;
});
