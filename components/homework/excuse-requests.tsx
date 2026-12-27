"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ExcuseToRead } from "@/lib/homework/excuse-state";

type Read = Pick<ExcuseToRead, "id" | "askedAt">;

async function send({ id, askedAt }: Read, approve: boolean): Promise<string | null> {
  const response = await fetch(`/api/homework/excuses/${encodeURIComponent(id)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ approve, askedAt }) }).catch(() => null);
  if (response?.ok) return null;
  if (response?.status === 404) return "This request isn't there anymore. They may have taken it back or turned the work in.";
  if (response?.status === 409) return "They asked again, so your answer wasn't saved. Read the new reason first.";
  return "Your answer wasn't saved. Try again in a moment.";
}

function Request({ request, onAnswer }: { request: ExcuseToRead; onAnswer: (request: ExcuseToRead, approve: boolean) => Promise<void> }) {
  const { fellow, week, title, reason, status } = request;
  const [busy, setBusy] = useState(false);

  async function answer(approve: boolean) {
    setBusy(true);
    await onAnswer(request, approve);
    setBusy(false);
  }

  return (
    <li className="grid gap-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium">
          {fellow}: week {week}, {title}
        </p>
        {status !== "ASKED" && <Badge variant="outline">{status === "APPROVED" ? "Approved" : "Not approved"}</Badge>}
      </div>
      <p className="whitespace-pre-wrap break-words">{reason}</p>
      <div className="flex flex-wrap gap-2">
        {status !== "APPROVED" && (
          <Button size="sm" disabled={busy} onClick={() => void answer(true)} aria-label={`Approve ${fellow}, ${title}`}>
            Approve
          </Button>
        )}
        {status !== "DECLINED" && (
          <AskFirst
            trigger={
              <Button size="sm" variant="outline" disabled={busy} aria-label={`Don't approve ${fellow}, ${title}`}>
                Don&apos;t approve
              </Button>
            }
            name={fellow}
            title={`Don't approve this for ${fellow}?`}
            body={<p>{`They still have to turn in "${title}". They see your answer, and you can change it later.`}</p>}
            doIt="Don't approve"
            doing="Saving..."
            keep="Cancel"
            quiet
            onYes={async () => {
              await answer(false);
              return true;
            }}
          />
        )}
      </div>
    </li>
  );
}

/** Who asked to be excused, and why. The ones that wait for an answer come first, and answered ones are folded. */
export function ExcuseRequests({ requests, onAnswer = send }: { requests: ExcuseToRead[]; /** Stories pass their own. */ onAnswer?: typeof send }) {
  // Kept here and not with the request, because a request that's gone takes its row with it.
  const [problem, setProblem] = useState<string | null>(null);
  const router = useRouter();
  async function answer(request: ExcuseToRead, approve: boolean) {
    const wrong = await onAnswer(request, approve);
    setProblem(wrong && `${request.fellow}, ${request.title}: ${wrong}`);
    router.refresh();
  }
  if (requests.length === 0 && !problem) return null;
  const waiting = requests.filter(({ status }) => status === "ASKED");
  const answered = requests.filter(({ status }) => status !== "ASKED");
  const list = (shown: ExcuseToRead[]) => (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card">
      {shown.map((request) => (
        <Request key={request.id} request={request} onAnswer={answer} />
      ))}
    </ul>
  );
  return (
    <section aria-labelledby="excuses" className="mb-8 grid gap-3">
      <div>
        <h2 id="excuses" className="font-heading text-xl font-semibold">
          Asked to be excused
        </h2>
        <p className="text-sm text-muted-foreground">Only this section&apos;s TA and the instructor can read the reasons.</p>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {waiting.length > 0 ? list(waiting) : <p>Nobody is waiting for an answer.</p>}
      {answered.length > 0 && (
        <details className="grid gap-3">
          <summary className="w-fit cursor-pointer font-medium">Answered ({answered.length})</summary>
          <div className="mt-3">{list(answered)}</div>
        </details>
      )}
    </section>
  );
}
