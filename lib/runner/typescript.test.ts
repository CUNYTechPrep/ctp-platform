import { describe, expect, it } from "vitest";

import { formatValue } from "./format";
import { compileTypeScript, describeError, lineFromStack } from "./typescript";

const errorOf = (source: string) => {
  const result = compileTypeScript(source);
  return result.ok ? null : result.error;
};

describe("compileTypeScript", () => {
  it("removes types and keeps every line where it was", () => {
    const source = `interface A {\n  x: number;\n}\nenum Size { S, M }\nclass P {\n  constructor(private n: number) {}\n}\nexport function f<T>(a: A, b?: T): number {\n  return (a.x as number)! + Size.M;\n}\n`;
    const result = compileTypeScript(source);
    if (!result.ok) throw new Error(result.error.message);
    expect(result.js).not.toContain("interface");
    expect(result.js.split("\n")).toHaveLength(source.split("\n").length);
    expect(result.js.split("\n")[7]).toContain("function f");
  });

  it("names the line of a typo, without repeating the position in the message", () => {
    expect(errorOf("const a = 1;\nconst b = [1, 2;\n")).toEqual({ message: expect.stringMatching(/^SyntaxError: [^(]+$/), line: 2 });
    expect(errorOf("let a = 1;\nlet a = 2;\n")).toMatchObject({ line: 2 });
  });

  it("refuses imports in plain words, but not types or exports", () => {
    expect(errorOf(`\nimport fs from "fs";\n`)).toMatchObject({ line: 2, message: expect.stringContaining("can't import packages") });
    expect(errorOf(`export * from "https://example.com/x.js";`)).not.toBeNull();
    expect(errorOf("export const a = 1;\nexport { a as b };\n")).toBeNull();
  });

  it("allows await at the top", () => {
    expect(errorOf("await Promise.resolve(1);\n")).toBeNull();
  });
});

describe("lineFromStack", () => {
  const url = "blob:null/1234-5678";
  it.each([
    ["Chrome", `TypeError: x\n    at price (${url}:5:22)\n    at ${url}:9:1`],
    ["Firefox", `price@${url}:5:22\n@${url}:9:1\n`],
    ["Safari", `price@${url}:5:22\nmodule code@${url}:9:1`],
  ])("reads a %s stack", (_browser, stack) => {
    expect(lineFromStack(stack, url)).toBe(5);
  });

  it("gives no line when the stack names none", () => {
    expect(lineFromStack("Error: x\n    at https://example.com/a.js:1:2", url)).toBeNull();
    expect(lineFromStack(undefined, url)).toBeNull();
  });
});

describe("describeError", () => {
  it("handles errors and things that are not errors", () => {
    expect(describeError(new RangeError("too far"), "blob:x", formatValue)).toEqual({ message: "RangeError: too far", line: null });
    expect(describeError({ code: 1 }, "blob:x", formatValue)).toEqual({ message: "Uncaught { code: 1 }", line: null });
  });

  it("survives an error that throws when it's read", () => {
    const error = new Error("fine");
    Object.defineProperty(error, "message", { get: () => { throw new Error("no"); } });
    expect(describeError(error, "blob:x", formatValue)).toMatchObject({ message: expect.any(String), line: null });
  });
});
