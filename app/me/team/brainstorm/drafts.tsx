"use client";

import { AlertTriangle, Check } from "lucide-react";

import { AskFirst } from "@/components/ctp/ask-first";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { adviceOn, formUrl, issueText } from "@/lib/brainstorm/draft";
import type { Chat, OnPage } from "@/lib/brainstorm/kept-chat";
import { MAX_DRAFTS, type Brainstorm, type Issue } from "@/lib/brainstorm/shapes";

import { blank, DraftForm } from "./draft-form";

const LINK = "text-link underline underline-offset-4";
/** In a new tab, because this page would be gone. */
const IssueLink = ({ issue: { url, number, title, team } }: { issue: Issue }) => (
  <><a href={url} target="_blank" rel="noreferrer" className={LINK}>#{number} {title}<span className="sr-only">, in a new tab</span></a>{team && ` (${team})`}</>
);

function Details({ draft, page }: { draft: OnPage; page: Brainstorm }) {
  const { title, done, week, labels, blockedBy, used } = draft;
  return (
    <div className="grid min-w-0 gap-3">
      {done && <div><p className="text-sm font-medium">Done when</p><p className="break-words whitespace-pre-wrap">{done}</p></div>}
      <p className="text-sm text-muted-foreground">{[week === null ? "No week yet" : `Week ${week}`, ...labels].join(" · ")}</p>
      {blockedBy.length > 0 && <p className="text-sm break-words">Blocked by {blockedBy.map((issue, at) => <span key={issue.key}>{at > 0 && ", "}<IssueLink issue={issue} /></span>)}</p>}
      {!used && (
        <ul aria-label={`Look at this first: ${title}`} className="grid gap-1 text-sm">
          {adviceOn(draft, page).map(({ ok, text, issue }) => (
            <li key={text} className="flex items-start gap-2">
              {ok ? <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
              <span className="min-w-0 break-words">{!ok && <span className="sr-only">Look at this: </span>}{text}{issue && <> <IssueLink issue={issue} /></>}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The drafts of this chat. They're only here until someone opens them on GitHub or copies them. Every change is to the drafts as they are
    by then, because the AI or another tab can add one meanwhile. */
export function Drafts({ page, drafts, form, onChange, onForm }: { page: Brainstorm; drafts: OnPage[]; form: Chat["form"]; onChange: (change: (now: OnPage[]) => OnPage[]) => void; onForm: (form: Chat["form"]) => void }) {
  const change = (id: number, more: Partial<OnPage>) => onChange((now) => now.map((one) => (one.id === id ? { ...one, ...more } : one)));
  const close = () => onForm(null);
  function add(draft: NonNullable<Chat["form"]>["draft"]) {
    // The AI can have filled the page while they were writing. The form stays then.
    if (drafts.length >= MAX_DRAFTS) return void toast.error("There's no room for this draft", { description: `You can have ${MAX_DRAFTS} here. Remove one, then press Done again.` });
    onChange((now) => [...now, { ...draft, id: Math.max(0, ...now.map(({ id }) => id)) + 1, used: false }]);
    close();
  }
  async function copy(draft: OnPage) {
    try {
      await navigator.clipboard.writeText(issueText(draft));
      change(draft.id, { used: true });
      toast.success("Copied");
    } catch {
      toast.error("Your browser didn't copy it", { description: "Select the text and copy it yourself." });
    }
  }
  return (
    <div className="grid min-w-0 gap-4">
      {drafts.length === 0 && form === null && <p className="text-muted-foreground">None yet. Ask the AI for one, or write it yourself.</p>}
      {drafts.length > 0 && (
        <ul className="grid min-w-0 gap-3">
          {drafts.map((draft) => {
            const about = <span className="sr-only">: {draft.title}</span>;
            if (form?.id === draft.id) return <li key={draft.id}><DraftForm page={page} isNew={false} draft={form.draft} onChange={(now) => onForm({ id: draft.id, draft: now })} onCancel={close} onDone={(changed) => { change(draft.id, { ...changed, used: false }); close(); }} /></li>;
            return (
              <li key={draft.id} className="grid min-w-0 gap-2 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-start gap-2">
                  <h3 className="min-w-0 flex-1 font-semibold break-words">{draft.title}</h3>
                  {draft.used && <Badge variant="secondary">Opened or copied</Badge>}
                </div>
                <Details draft={draft} page={page} />
                <div className="flex flex-wrap gap-2">
                  {page.repoUrl && (
                    <Button asChild size="sm" variant={draft.used ? "outline" : "default"}>
                      <a href={formUrl(page.repoUrl, draft)} target="_blank" rel="noreferrer" onClick={() => change(draft.id, { used: true })}>{draft.used ? "Open on GitHub again" : "Open on GitHub"}{about}<span className="sr-only">, in a new tab</span></a>
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => void copy(draft)}>Copy{about}</Button>
                  <Button size="sm" variant="outline" disabled={form !== null} onClick={() => onForm({ id: draft.id, draft: { title: draft.title, done: draft.done, week: draft.week, labels: draft.labels, blockedBy: draft.blockedBy } })}>Change{about}</Button>
                  <AskFirst name={draft.title} title="Remove this draft?" body={draft.used ? "It goes away here. An issue you made from it stays on GitHub." : "It isn't on GitHub, and nobody can get it back."} doIt="Remove" doing="Removing…" onYes={async () => { onChange((now) => now.filter(({ id }) => id !== draft.id)); return true; }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {form?.id === "new" ? (
        <DraftForm page={page} isNew draft={form.draft} onChange={(now) => onForm({ id: "new", draft: now })} onCancel={close} onDone={add} />
      ) : (
        <Button size="sm" variant="outline" className="w-fit" disabled={form !== null || drafts.length >= MAX_DRAFTS} onClick={() => onForm({ id: "new", draft: blank(page.labels) })}>Write a draft</Button>
      )}
      {drafts.length > 0 && <p className="text-sm text-muted-foreground">GitHub&apos;s form opens filled in, and nothing is sent until you press the button there. Check the milestone before you do. Your team sees a draft once it&apos;s an issue.{!page.repoUrl && " Your team has no repo on the platform yet, so copy it instead."}</p>}
    </div>
  );
}
