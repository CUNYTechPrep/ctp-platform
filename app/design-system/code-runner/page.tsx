import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { CodeRunner } from "@/components/homework/code-runner";
import { Button } from "@/components/ui/button";
import { requireDevelopmentHelpOrChecks } from "@/lib/auth/program";
import { SAMPLE_STARTER, SAMPLE_TESTS } from "@/lib/runner/sample";

export const metadata: Metadata = {
  title: "Code runner | CTP Engineering Platform",
};

export default async function CodeRunnerPage() {
  await requireDevelopmentHelpOrChecks("/design-system/code-runner");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Code runner"
        description="TypeScript and Python, run in your own browser. This problem is made up, for trying the runner out."
        actions={
          <Button asChild variant="outline">
            <Link href="/design-system/code-runner/checks">Check this browser</Link>
          </Button>
        }
      />
      <CodeRunner initialDrafts={SAMPLE_STARTER} tests={SAMPLE_TESTS} className="max-w-4xl" />
    </div>
  );
}
