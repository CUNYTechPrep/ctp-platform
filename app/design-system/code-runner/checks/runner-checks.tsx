"use client";

import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CheckReport, CheckResult, runChecks as runChecksType } from "@/lib/runner/checks";
import { isRunnerLanguage, type RunnerLanguage } from "@/lib/runner/protocol";

type Run = typeof runChecksType;

/**
 * A browser driven by WebDriver, as in CI, starts by itself with ?run. With
 * ?run=python or ?run=typescript it fills the memory in that language instead. A
 * person presses the button and never gets that, because it can crash their tab.
 */
export function RunnerChecks({ loadChecks = () => import("@/lib/runner/checks").then(({ runChecks }) => runChecks) }: { loadChecks?: () => Promise<Run> }) {
  const [state, setState] = useState<"idle" | "running" | "done" | "failed">("idle");
  const [results, setResults] = useState<CheckResult[]>([]);
  const [report, setReport] = useState<CheckReport | null>(null);
  const started = useRef(false);

  async function start(memory?: RunnerLanguage) {
    if (started.current) return;
    started.current = true;
    setState("running");
    setResults([]);
    setReport(null);
    try {
      const runChecks = await loadChecks();
      setReport(await runChecks({ memory, onResult: (result) => setResults((all) => [...all, result]) }));
      setState("done");
    } catch {
      setState("failed");
    } finally {
      started.current = false;
    }
  }

  useEffect(() => {
    const run = new URLSearchParams(window.location.search).get("run");
    const what = new URLSearchParams(window.location.search).get("diagnose");
    if (navigator.webdriver && what !== null) {
      void import("@/lib/runner/diagnose").then(({ diagnose }) => diagnose(what, (result) => setResults((all) => [...all, result]))).then(setReport);
      return;
    }
    if (navigator.webdriver && run !== null) void start(isRunnerLanguage(run) ? run : undefined);
    // Once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const failed = results.filter(({ ok }) => !ok).length;
  const summary =
    state === "idle"
      ? "Not started"
      : state === "running"
        ? `Running: ${results.length} done so far`
        : state === "failed"
          ? "The checks couldn't start. Check your connection and try again."
          : failed === 0
          ? `All ${results.length} checks passed`
          : `${failed} of ${results.length} checks failed`;

  return (
    <section className="flex flex-col gap-6" data-state={state} data-testid="runner-checks">
      <div className="flex flex-wrap items-center gap-4">
        <Button onClick={() => void start()} disabled={state === "running"}>
          Run the checks
        </Button>
        <p role="status">{summary}</p>
      </div>
      {results.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Result</TableHead>
              <TableHead>Check</TableHead>
              <TableHead>What happened</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {results.map((result) => (
              <TableRow key={result.name}>
                <TableCell>
                  <Badge variant={result.ok ? "secondary" : "destructive"}>{result.ok ? "Passed" : "Failed"}</Badge>
                </TableCell>
                <TableCell className="whitespace-normal">{result.name}</TableCell>
                <TableCell className="whitespace-normal break-words font-mono text-xs">{result.detail}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {report && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timing</TableHead>
                <TableHead>Milliseconds</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.timings.map(({ name, ms }) => (
                <TableRow key={name}>
                  <TableCell>{name}</TableCell>
                  <TableCell>{ms}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <script type="application/json" id="runner-report" dangerouslySetInnerHTML={{ __html: JSON.stringify(report).replaceAll("<", "\\u003c") }} />
        </>
      )}
    </section>
  );
}
