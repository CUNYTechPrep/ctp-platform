// Runs harness.py in the real Pyodide, in Node. What a browser adds (the locked
// frame, stopping a loop) is checked by /design-system/code-runner/checks.

import { readFileSync } from "node:fs";
import { loadPyodide } from "pyodide";
import { beforeAll, describe, expect, it } from "vitest";

import type { JsonValue, RunnerError, TestResult } from "../protocol";
import { SAMPLE_FINISHED, SAMPLE_STARTER, SAMPLE_TESTS } from "../sample";

type Harness = { load(source: string): string; call(name: string, args: string, expected: string): string; finish(): void };

let harness: Harness;
let printed: [string, string][] = [];

beforeAll(async () => {
  const pyodide = await loadPyodide();
  const make = pyodide.runPython(readFileSync(new URL("./harness.py", import.meta.url), "utf8")) as (emit: (stream: string, text: string) => void) => Harness;
  harness = make((stream, text) => printed.push([stream, text]));
}, 60_000);

const load = (source: string) => {
  printed = [];
  return (JSON.parse(harness.load(source)) as { error: RunnerError | null }).error;
};
const call = (name: string, args: JsonValue[], expected: JsonValue) => JSON.parse(harness.call(name, JSON.stringify(args), JSON.stringify(expected))) as TestResult;
const text = (stream: string) => printed.filter(([from]) => from === stream).map(([, part]) => part).join("");

describe("harness.py", () => {
  it("sends prints on, and errors to the other stream", () => {
    expect(load(`import sys\nprint("a", 1)\nprint("no break", end="")\nprint("bad", file=sys.stderr)\n`)).toBeNull();
    expect(text("out")).toBe("a 1\nno break");
    expect(text("err")).toBe("bad\n");
  });

  it("runs the sample tests", () => {
    const run = (source: string) => {
      expect(load(source)).toBeNull();
      return SAMPLE_TESTS.tests.map((test) => call("longest_name", SAMPLE_TESTS.params.map((param) => test.input[param]!), test.expected).status);
    };
    expect(run(SAMPLE_FINISHED.python)).toEqual(["passed", "passed", "passed"]);
    expect(run(SAMPLE_STARTER.python)).toEqual(["failed", "failed", "passed"]);
  });

  it("names the line of a typo and of a crash", () => {
    expect(load("total = 1\nif total == 1\n    print(total)\n")).toEqual({ message: "SyntaxError: expected ':'", line: 2 });
    expect(load("def f(items):\n    return items[0]\n\nprint(f([]))\n")).toEqual({ message: "IndexError: list index out of range", line: 2 });
    expect(load("class Broken(Exception):\n    def __str__(self):\n        return 1 / 0\n\nraise Broken()\n")).toEqual({ message: "Broken", line: 5 });
    expect(load("def f():\n    return f()\nf()\n")).toMatchObject({ message: expect.stringContaining("RecursionError"), line: 2 });
  });

  it("starts each run with an empty namespace", () => {
    load("left = 1\n");
    load(`print("left" in globals())\n`);
    expect(text("out")).toBe("False\n");
  });

  it("puts changed modules and builtins back, and keeps them working", () => {
    load("import math, json, builtins, fractions\nmath.pi = 3\nmath.extra = 1\njson.dumps = None\nbuiltins.len = lambda x: 7\nfractions.Fraction = None\nbuiltins.getattr = None\ndel math.tau\n");
    expect(load(`import math, json, fractions, random\nprint(math.pi > 3, hasattr(math, "extra"), math.tau > 6, json.dumps([1]), len("ab"), fractions.Fraction(1, 2), 0 <= random.random() < 1)\n`)).toBeNull();
    expect(text("out")).toBe("True False True [1] 2 1/2 True\n");
    expect(call("missing", [], 1)).toMatchObject({ status: "error" });
  });

  it("puts changed lists and the list of modules back", () => {
    load(`import sys, string\nsys.path.append("/left")\nsys.modules["math"] = None\nsys.modules["fractions"] = None\ndel sys.modules["json"]\nsys.modules["string"] = sys\n`);
    expect(load(`import sys, math, json, fractions, string\nprint("/left" in sys.path, math.floor(1.5), json.dumps([1]), fractions.Fraction(1, 2), string.digits)\n`)).toBeNull();
    expect(text("out")).toBe("False 1 [1] 1/2 0123456789\n");
    load("import sys\nsys.modules.clear()\n");
    expect(load("import math\nprint(math.floor(2.5))\n")).toBeNull();
  });

  it("drops the tasks that a run left for later", async () => {
    const LEFT = "import asyncio\nasync def later():\n    print('late')\nasync def slow():\n    await asyncio.sleep(0.01)\n    print('slow')\nasyncio.ensure_future(later())\nasyncio.ensure_future(slow())\nprint('now')\n";
    const wait = () => new Promise((resolve) => setTimeout(resolve, 100));
    load(LEFT);
    await wait();
    expect(text("out")).toBe("now\nlate\nslow\n");
    load(LEFT);
    harness.finish();
    await wait();
    expect(text("out")).toBe("now\n");
  });

  it("does that quickly", () => {
    load("import math\n");
    const from = performance.now();
    for (let i = 0; i < 10; i += 1) load("import math\nmath.pi = 3\n");
    expect((performance.now() - from) / 10).toBeLessThan(50);
  });

  it("explains input() and lets exit() end the run", () => {
    expect(load("name = input()\n")).toMatchObject({ message: expect.stringContaining("input() doesn't work on this page"), line: 1 });
    expect(load("import sys\nprint(1)\nsys.exit()\nprint(2)\n")).toBeNull();
    expect(text("out")).toBe("1\n");
  });

  it("gives each call a fresh input and compares plainly", () => {
    load("def take(items):\n    items.append(1)\n    return tuple(items)\ndef one():\n    return 1\ndef nothing():\n    pass\ndef crash(a):\n    return a.x\n");
    expect(call("take", [[]], [1])).toEqual({ status: "passed", got: "(1,)", expected: "[1]" });
    expect(call("take", [[]], [1])).toMatchObject({ status: "passed" });
    expect(call("one", [], true)).toEqual({ status: "failed", got: "1", expected: "True" });
    expect(call("one", [], 1.0)).toMatchObject({ status: "passed" });
    expect(call("nothing", [], null)).toEqual({ status: "passed", got: "None", expected: "None" });
    expect(call("crash", [1], 1)).toMatchObject({ status: "error", error: { line: 9 } });
    expect(call("missing", [], 1)).toMatchObject({ status: "error", error: { message: expect.stringContaining("no function called missing"), line: null } });
  });
});
