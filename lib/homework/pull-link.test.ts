import { expect, it } from "vitest";

import { samePull, unfinishedPull } from "./pull-link";

it.each(["https://github.com/maya/notes/pull/1", "https://github.com/CUNYTechPrep/my.notes_2/pull/1204", "  https://github.com/a-b/c/pull/7\n"])("takes %s", (link) => expect(unfinishedPull(link)).toBeNull());

it.each([
  "",
  "https://github.com/maya/notes",
  "https://github.com/maya/notes/pulls",
  "https://github.com/maya/notes/pull/",
  "https://github.com/maya/notes/pull/0",
  "https://github.com/maya/notes/pull/1/",
  "https://github.com/maya/notes/pull/1/files",
  "https://github.com/maya/notes/pull/1#issuecomment-2",
  "https://github.com/maya/notes/pull/1?w=1",
  "https://github.com/maya/notes/issues/1",
  "http://github.com/maya/notes/pull/1",
  "https://www.github.com/maya/notes/pull/1",
  "https://github.com.example.com/maya/notes/pull/1",
  "https://me@github.com/maya/notes/pull/1",
  "https://gitlab.com/maya/notes/pull/1",
  "github.com/maya/notes/pull/1",
  "https://github.com/maya/notes/pull/1 and more",
])("doesn't take %j", (link) => expect(unfinishedPull(link)).toMatch(/isn't the link to a pull request/));

it("knows the same pull request in other capitals", () => {
  expect(samePull("https://github.com/Maya/Notes/pull/1", " https://github.com/maya/notes/pull/1")).toBe(true);
  expect(samePull("https://github.com/maya/notes/pull/1", "https://github.com/maya/notes/pull/2")).toBe(false);
  expect(samePull("https://github.com/maya/notes", "https://github.com/maya/notes")).toBe(false);
});
