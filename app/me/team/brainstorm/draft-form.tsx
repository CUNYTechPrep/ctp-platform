"use client";

import { X } from "lucide-react";
import { useId, useState } from "react";

import { Combobox } from "@/components/ctp/combobox";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LABELS, MAX_DONE, MAX_TITLE, type Brainstorm, type DraftIssue, type Issue } from "@/lib/brainstorm/shapes";

const SELECT = "h-10 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm";
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
const nameOf = ({ number, title, team }: Issue) => `#${number} ${title}${team ? ` (${team})` : ""}`;

/** A new draft, before anything is typed. */
export const blank = (own: string[]): DraftIssue => ({ title: "", done: "", week: null, labels: [LABELS[0], ...own], blockedBy: [] });

/** Writes a draft, or changes one. The page has what's in the boxes, so it can keep it. */
export function DraftForm({ page: { weeks, issues, labels: own }, isNew, draft, onChange, onDone, onCancel }: { page: Brainstorm; isNew: boolean; draft: DraftIssue; onChange: (draft: DraftIssue) => void; onDone: (draft: DraftIssue) => void; onCancel: () => void }) {
  const id = useId();
  const { title, done, week, labels, blockedBy: blockers } = draft;
  const set = (more: Partial<DraftIssue>) => onChange({ ...draft, ...more });
  const [find, setFind] = useState("");

  const others = issues.filter((issue) => issue.open && !blockers.some(({ key }) => key === issue.key));
  const every = [...new Set([...LABELS, ...own, ...labels])];
  return (
    <form
      aria-label={isNew ? "Write a draft" : "Change this draft"}
      className="grid gap-4 rounded-lg border border-border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim()) onDone({ ...draft, title: title.trim(), done: done.trim() });
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-title`}>Title</Label>
        <Input id={`${id}-title`} value={title} maxLength={MAX_TITLE} autoFocus onChange={(event) => set({ title: event.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-done`}>Done when</Label>
        <Textarea id={`${id}-done`} rows={4} value={done} maxLength={MAX_DONE} aria-describedby={`${id}-done-help`} onChange={(event) => set({ done: event.target.value })} />
        <p id={`${id}-done-help`} className="text-sm text-muted-foreground">What someone can check, one thing on each line.</p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-week`}>Week</Label>
        <select id={`${id}-week`} className={SELECT} value={week ?? ""} onChange={(event) => set({ week: event.target.value ? Number(event.target.value) : null })}>
          <option value="">No week yet</option>
          {weeks.map((one) => <option key={one.week} value={one.week}>Week {one.week}, due {DAY.format(new Date(one.due))}</option>)}
        </select>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Labels</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {every.map((label) => (
            <Label key={label} className="flex items-center gap-2 font-normal"><Checkbox checked={labels.includes(label)} onCheckedChange={(on) => set({ labels: on === true ? [...labels, label] : labels.filter((one) => one !== label) })} /> {label}</Label>
          ))}
        </div>
      </fieldset>
      {(others.length > 0 || blockers.length > 0) && (
        <div className="grid gap-2">
          {blockers.length > 0 && (
            <ul aria-label="Blocked by" className="grid gap-1">
              {blockers.map((issue) => (
                <li key={issue.key} className="flex items-center gap-2">
                  <span className="min-w-0 break-words">{nameOf(issue)}</span>
                  <Button type="button" size="icon" variant="ghost" aria-label={`Take out ${nameOf(issue)}`} onClick={() => set({ blockedBy: blockers.filter(({ key }) => key !== issue.key) })}><X aria-hidden="true" className="size-4" /></Button>
                </li>
              ))}
            </ul>
          )}
          <Combobox
            label="Blocked by"
            value={find}
            options={others.map((issue) => ({ value: nameOf(issue), id: issue.key }))}
            noMatch="No open issue with these words."
            placeholder="Find an issue that has to be done first"
            onChange={setFind}
            onPick={({ id: key }) => {
              set({ blockedBy: [...blockers, ...others.filter((issue) => issue.key === key)] });
              setFind("");
            }}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!title.trim()}>Done</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
