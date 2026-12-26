import Link from "next/link";

import { QuotaGraph } from "@/components/homework/quota-graph";
import { dayInUtc, dollars, monthQuota, type CodeUse } from "@/lib/ai/code-use";

/** For a fellow with a Claude Code key: their own budget, and nobody else's. */
export function OwnCodeUse({ use, keyId, now }: { use: CodeUse; keyId: string; now: Date }) {
  const own = use.state === "ok" ? use.keys.find(({ id }) => id === keyId) : undefined;
  const quota = own && monthQuota(own, now);
  return (
    <section aria-labelledby="code-use" className="mt-12 grid min-w-0 gap-3">
      <div>
        <h2 id="code-use" className="font-heading text-xl font-semibold">Claude Code this month</h2>
        <p className="max-w-prose text-muted-foreground">
          {quota ? "What your key used of its budget. " : "What you used isn't available right now. Your key still works. "}
          <Link href="/docs/ai-limits" className="text-link underline underline-offset-4">How the budget works</Link>
        </p>
      </div>
      {quota && (
        <div className="max-w-md">
          <QuotaGraph name="Your budget" quota={quota} amount={dollars} moment={dayInUtc} again={`on ${dayInUtc(quota.end)}`} />
        </div>
      )}
    </section>
  );
}
