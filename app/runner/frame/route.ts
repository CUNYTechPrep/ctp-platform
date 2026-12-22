// GET /runner/frame: the locked frame that runs a fellow's code (docs/code-runner.md).
// It holds nothing about anyone, so it needs no sign-in.

import { pyodideBase, runnerBase } from "virtual:runner-assets";

import { frameResponse } from "@/lib/runner/frame/page";

export function GET(request: Request): Response {
  return frameResponse(new URL(request.url).origin, { runnerBase, pyodideBase });
}
