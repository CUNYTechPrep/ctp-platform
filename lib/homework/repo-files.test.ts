import { expect, it } from "vitest";

import { findProblems, readSemesterFile } from "./repo-files";

it("reads the semester a repo is for, and nothing else", () => {
  expect(readSemesterFile('{ "semester": "spring-2027" }')).toBe("spring-2027");
  for (const wrong of ["", "{}", '{ "semester": "../x" }', '{ "semester": "a/b" }', '{ "semester": "spring-2027", "more": 1 }']) expect(readSemesterFile(wrong), wrong).toBeNull();
});

it("finds the same problems in a repo for one semester and in a folder with more", () => {
  const files = ["week-01/01-plants/problem.md", "week-01/01-plants/staff/solution.py", "week-01/01-plants/data/plants.csv", "week-01/02-not-yet/starter.py", "README.md"];
  const [found] = findProblems(files, "spring-2027");
  expect(findProblems(files, "spring-2027")).toHaveLength(1);
  expect(found).toEqual({ folder: "spring-2027/week-01/01-plants", files: [{ name: "problem.md", path: files[0] }, { name: "staff/solution.py", path: files[1] }, { name: "data/plants.csv", path: files[2] }] });
  expect(findProblems(files.map((path) => `spring-2027/${path}`), null).map(({ folder, files: its }) => [folder, its.length])).toEqual([["spring-2027/week-01/01-plants", 3]]);
});

it("leaves out what it doesn't know, but not in data/, so a wrong dataset is a mistake and not a surprise", () => {
  const names = findProblems(["week-01/01-a/problem.md", "week-01/01-a/notes.txt", "week-01/01-a/data/Plants.xlsx", "week-01/01-a/old/problem.md"], "s")[0]!.files.map(({ name }) => name);
  expect(names).toEqual(["problem.md", "data/Plants.xlsx"]);
});

it("keeps a notebook with any name, so a wrong one is a mistake too, and leaves out one for staff", () => {
  const names = findProblems(["problem.md", "notebook.ipynb", "analysis.ipynb", "staff/answers.ipynb", ".ipynb_checkpoints/notebook-checkpoint.ipynb"].map((name) => `week-01/01-a/${name}`), "s")[0]!.files.map(({ name }) => name);
  expect(names).toEqual(["problem.md", "notebook.ipynb", "analysis.ipynb"]);
});
