// Turns the fellow's TypeScript into JavaScript that the worker can import.
//
// Babel's parser runs first, because it names the line of a typo in plain words.
// A browser does not say where a syntax error is when a module fails to import.
// Sucrase then removes the types. It keeps every line where it was, so a line
// number from the browser is a line number in the fellow's code. Types are
// removed and not checked: a type error does not show up here.

import { parse } from "@babel/parser";
import { transform } from "sucrase";

import type { RunnerError } from "./protocol";

export type CompileResult = { ok: true; js: string } | { ok: false; error: RunnerError };

type ParserError = { message: string; loc?: { line: number } };

const NO_IMPORTS = "This page can't import packages. Everything these problems need is built into the language.";

export function compileTypeScript(source: string): CompileResult {
  try {
    const { program } = parse(source, { sourceType: "module", plugins: ["typescript"] });
    for (const node of program.body) {
      const importsFrom = "source" in node && node.source && !("importKind" in node && node.importKind === "type");
      if (importsFrom) return { ok: false, error: { message: NO_IMPORTS, line: node.loc?.start.line ?? null } };
    }
  } catch (error) {
    const { message, loc } = error as ParserError;
    // "Missing semicolon. (3:10)" ends with the position, which the page shows by itself.
    return { ok: false, error: { message: `SyntaxError: ${message.replace(/\s*\(\d+:\d+\)$/, "")}`, line: loc?.line ?? null } };
  }
  try {
    return { ok: true, js: transform(source, { transforms: ["typescript"], disableESTransforms: true }).code };
  } catch (error) {
    const { message, loc } = error as ParserError;
    return { ok: false, error: { message: `SyntaxError: ${message}`, line: loc?.line ?? null } };
  }
}

/**
 * Line in the fellow's code that an error came from. Chrome, Firefox and Safari
 * write stacks differently, but all of them put "<module url>:<line>:<column>"
 * on each line, with the innermost call first.
 */
export function lineFromStack(stack: unknown, moduleUrl: string): number | null {
  if (typeof stack !== "string") return null;
  const at = stack.indexOf(`${moduleUrl}:`);
  if (at === -1) return null;
  const match = /^(\d+)/.exec(stack.slice(at + moduleUrl.length + 1));
  return match ? Number(match[1]) : null;
}

/** An error thrown by the fellow's code, as one line and a line number. */
export function describeError(thrown: unknown, moduleUrl: string, format: (value: unknown) => string): RunnerError {
  try {
    if (thrown instanceof Error) {
      const message = thrown.message ? `${thrown.name}: ${thrown.message}` : String(thrown.name);
      return { message, line: lineFromStack(thrown.stack, moduleUrl) };
    }
  } catch {
    // The error's own message or name threw when it was read.
    return { message: "Uncaught error that could not be shown", line: null };
  }
  return { message: `Uncaught ${format(thrown)}`, line: null };
}
