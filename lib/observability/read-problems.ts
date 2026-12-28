// Counts the problems in Cloudflare's log by name (lib/problems.ts). Only the names and how often, and none of the lines.

import { z } from "zod";

import type { RuntimeEnv } from "../env";
import { isProblem, PROBLEMS, type Problem } from "../problems";
import { askCloudflare, connectionOf } from "./cloudflare";
import { logError } from "./log";

/** Cloudflare keeps its logs this long. */
export const PROBLEM_DAYS = 7;

export type ProblemCount = { problem: Problem; says: string; count: number };
export type ProblemCounts = { state: "ok" | "sample"; problems: ProblemCount[] } | { state: "off" | "unavailable" };

const answerSchema = z.object({
  success: z.literal(true),
  result: z.object({ calculations: z.array(z.object({ aggregates: z.array(z.object({ count: z.number(), groups: z.array(z.object({ key: z.string(), value: z.union([z.string(), z.number(), z.boolean()]) })).optional() })) })) }),
});

export async function readProblemCounts(env: RuntimeEnv, now: Date, fetcher: typeof fetch = fetch): Promise<ProblemCounts> {
  const connection = connectionOf(env);
  if (!connection) return { state: "off" };
  let status: number | null = null;
  try {
    const answer = await askCloudflare(
      connection,
      "workers/observability/telemetry/query",
      JSON.stringify({
        queryId: "platform-dashboard",
        timeframe: { from: now.getTime() - PROBLEM_DAYS * 86_400_000, to: now.getTime() },
        view: "calculations",
        // It isn't kept as one of the account's queries.
        dry: true,
        ignoreSeries: true,
        limit: 200,
        parameters: {
          calculations: [{ operator: "count", alias: "times" }],
          filters: [{ key: "$metadata.service", operation: "eq", type: "string", value: connection.worker }, { key: "problem", operation: "exists", type: "string" }],
          groupBys: [{ type: "string", value: "problem" }],
          orderBy: { value: "times", order: "desc" },
          limit: 200,
        },
      }),
      fetcher,
      (each) => (status = each),
    );
    const { calculations } = answerSchema.parse(answer).result;
    const problems = (calculations[0]?.aggregates ?? []).flatMap(({ count, groups = [] }) => {
      // Only a name of ours goes on, whatever else is in the log.
      const name = groups.find(({ key }) => key === "problem")?.value;
      return isProblem(name) ? [{ problem: name, says: PROBLEMS[name], count }] : [];
    });
    return { state: "ok", problems: problems.sort((a, b) => b.count - a.count) };
  } catch (error) {
    logError("dashboard.problems.no_answer", { status }, error);
    return { state: "unavailable" };
  }
}
