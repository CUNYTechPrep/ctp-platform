import type { Metadata } from "next";

import { PageHeader } from "@/components/ctp/page-header";
import { requireDevelopmentHelpOrChecks } from "@/lib/auth/program";

import { RunnerChecks } from "./runner-checks";

export const metadata: Metadata = {
  title: "Code runner checks | CTP Engineering Platform",
};

export default async function RunnerChecksPage() {
  await requireDevelopmentHelpOrChecks("/design-system/code-runner/checks");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Code runner checks"
        description="Runs the code runner's own checks in this browser. They take about a minute, and the first time they load Python."
      />
      <RunnerChecks />
    </div>
  );
}
