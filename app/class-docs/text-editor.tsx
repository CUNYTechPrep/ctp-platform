"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CLASS_LIMITS, notReady, sameWords, type Part, type SavedText, type Words } from "@/lib/class-docs/parts";
import type { SectionName } from "@/lib/class-docs/service";
import { formatClassTime } from "@/lib/homework/weeks";
import type { TrackName } from "@/lib/permissions";

import { sendText } from "./send-text";
import { ClassWords } from "./week-text";

/** One box for each section, also for one that has nothing yet. */
const withSections = (words: Words, sections: readonly SectionName[]): Words => ({ ...words, sections: sections.map(({ id }) => words.sections.find((one) => one.id === id) ?? { id, speaker: "", note: "" }) });

function Box({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: (props: { id: string; "aria-describedby": string | undefined; "aria-invalid": true | undefined }) => ReactNode }) {
  const id = useId();
  const described = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-describedby": described, "aria-invalid": error ? true : undefined })}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

type Difference = { key: string; name: string; theirs: string; use: (mine: Words) => Words; /** Keeps both. */ add?: (mine: Words) => Words };

/** What somebody else has in a box that isn't in mine. */
function differencesOf(mine: Words, theirs: Words, sections: readonly SectionName[]): Difference[] {
  const line = (key: "title" | "speaker", name: string): Difference[] => (mine[key].trim() === theirs[key].trim() ? [] : [{ key, name, theirs: theirs[key], use: (words) => ({ ...words, [key]: theirs[key] }) }]);
  return [
    ...line("title", "Title"),
    ...line("speaker", "Speaker"),
    ...(mine.body.includes(theirs.body.trim()) && (theirs.body.trim() !== "" || mine.body.trim() === "")
      ? []
      : [{ key: "body", name: "Text", theirs: theirs.body, use: (words: Words) => ({ ...words, body: theirs.body }), ...(theirs.body.trim() === "" ? {} : { add: (words: Words) => ({ ...words, body: `${words.body.trimEnd()}\n\n${theirs.body}`.trimStart() }) }) }]),
    ...sections.flatMap(({ id, name }) => {
      const of = (words: Words) => words.sections.find((one) => one.id === id) ?? { id, speaker: "", note: "" };
      return (["speaker", "note"] as const).flatMap((key): Difference[] =>
        of(mine)[key].trim() === of(theirs)[key].trim() ? [] : [{ key: `${id} ${key}`, name: `${key === "speaker" ? "Speaker" : "Note"} for ${name}`, theirs: of(theirs)[key], use: (words) => ({ ...words, sections: words.sections.map((one) => (one.id === id ? { ...one, [key]: of(theirs)[key] } : one)) }) }],
      );
    }),
    ...(mine.published === theirs.published ? [] : [{ key: "published", name: "The class can see it", theirs: theirs.published ? "Yes" : "No, it's a draft", use: (words: Words) => ({ ...words, published: theirs.published }) }]),
  ];
}

type Props = { of: { semesterId: string; track: TrackName }; part: Part; /** "Week 4" or the name of the page. */ name: string; about: string; saved: SavedText; sections: SectionName[]; backHref: string };

/** Writes one week or one page. Nothing is saved until they press Save, and never over words of someone else that they haven't seen. */
export function TextEditor({ of, part, name, about, saved: first, sections, backHref }: Props) {
  const router = useRouter();
  const [saved, setSaved] = useState(first);
  const [words, setWords] = useState(() => withSections(first.words, sections));
  const [theirs, setTheirs] = useState<SavedText | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [problem, setProblem] = useState<{ message: string; field?: "title" | "body" } | null>(null);
  const conflict = useRef<HTMLHeadingElement>(null);
  useEffect(() => conflict.current?.focus(), [theirs]);
  const isWeek = part.kind === "WEEK";
  const dirty = !sameWords(saved.words, words);
  useAskBeforeLeaving(() => dirty, "Your last changes here aren't saved, and leaving loses them. Leave anyway?");

  const change = (next: Partial<Words> | ((mine: Words) => Words)) => {
    setSaid("");
    setProblem(null);
    setWords((mine) => (typeof next === "function" ? next(mine) : { ...mine, ...next }));
  };
  const ofSection = (id: string, next: Partial<Words["sections"][number]>) => change((mine) => ({ ...mine, sections: mine.sections.map((one) => (one.id === id ? { ...one, ...next } : one)) }));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const early = notReady(part.kind, words);
    if (early) return setProblem(early);
    setBusy(true);
    setProblem(null);
    setSaid("");
    const sent = await sendText({ ...of, part, expected: saved.version, words });
    setBusy(false);
    if (sent.ok) {
      setSaved(sent.saved);
      setSaid(sent.saved.words.published ? "Saved. The class can see it." : "Saved as a draft.");
      router.refresh();
    } else if (sent.theirs) {
      // The next save is over theirs, which is on the page now.
      setSaved(sent.theirs);
      setTheirs(sent.theirs);
    } else setProblem({ message: sent.message, ...(sent.field ? { field: sent.field } : {}) });
  }

  const differences = theirs ? differencesOf(words, theirs.words, sections) : [];
  // After saving over theirs, their words stay on the page until it's left, to still copy from.
  const savedOver = theirs !== null && saved.version > theirs.version;
  const errorOf = (field: "title" | "body") => (problem?.field === field ? problem.message : null);
  return (
    <div>
      <Link href={backHref} className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-link hover:underline hover:underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" /> {isWeek ? "Syllabus" : name}
      </Link>
      <PageHeader title={saved.version === 0 ? `Write ${isWeek ? name : `the ${name.toLowerCase()} page`}` : `Edit ${isWeek ? name : `the ${name.toLowerCase()} page`}`} description={about} />
      <form onSubmit={(event) => void save(event)} className="grid gap-8 xl:grid-cols-2">
        <div className="grid content-start gap-5">
          {isWeek && (
            <>
              <Box label="Title" error={errorOf("title")}>
                {(props) => <Input {...props} value={words.title} maxLength={CLASS_LIMITS.title} autoComplete="off" onChange={(event) => change({ title: event.target.value })} />}
              </Box>
              <Box label="Speaker, if there is one">{(props) => <Input {...props} value={words.speaker} maxLength={CLASS_LIMITS.speaker} autoComplete="off" onChange={(event) => change({ speaker: event.target.value })} />}</Box>
            </>
          )}
          <Box
            label="Text"
            error={errorOf("body")}
            hint={
              <>
                {isWeek && "The date and the homework are there by themselves. "}Start a line with <code className="font-mono">##</code> for a heading or <code className="font-mono">-</code> for a list. A link is <code className="font-mono">[words](https://example.com)</code>.
              </>
            }
          >
            {(props) => <Textarea {...props} value={words.body} maxLength={CLASS_LIMITS.body} rows={isWeek ? 12 : 22} onChange={(event) => change({ body: event.target.value })} />}
          </Box>
          {isWeek && sections.length > 0 && (
            <section aria-labelledby="for-sections" className="grid gap-4">
              <div>
                <h2 id="for-sections" className="font-heading text-lg font-semibold">
                  Different for one section
                </h2>
                <p className="text-sm text-muted-foreground">Only that section reads it, and it&apos;s on the screen in class. Leave out anything about one fellow.</p>
              </div>
              {sections.map(({ id, name: section }) => {
                const own = words.sections.find((one) => one.id === id)!;
                return (
                  <fieldset key={id} className="grid gap-3 rounded-lg border border-border p-4">
                    <legend className="px-1 text-sm font-semibold">{section}</legend>
                    <Box label={`Another speaker for ${section}`}>{(props) => <Input {...props} value={own.speaker} maxLength={CLASS_LIMITS.speaker} autoComplete="off" onChange={(event) => ofSection(id, { speaker: event.target.value })} />}</Box>
                    <Box label={`Note for ${section}`}>{(props) => <Textarea {...props} value={own.note} maxLength={CLASS_LIMITS.note} rows={2} onChange={(event) => ofSection(id, { note: event.target.value })} />}</Box>
                  </fieldset>
                );
              })}
            </section>
          )}
          {theirs && differences.length > 0 && (
            <section aria-labelledby="theirs" className="grid gap-4 rounded-lg border-2 border-border p-4 data-open:border-destructive" data-open={savedOver ? undefined : ""}>
              <div>
                <h2 id="theirs" ref={conflict} tabIndex={-1} className="font-heading text-lg font-semibold outline-none">
                  {savedOver ? "What you saved over" : `${theirs.savedBy ?? "Somebody else"} saved this while you were writing`}
                </h2>
                <p>{savedOver ? `This is what ${theirs.savedBy ?? "somebody else"} had. It's gone once you leave this page.` : "Yours isn't saved yet, and it's still in the boxes above. Here is what they have that you don't. Take what you want to keep, and then save."}</p>
              </div>
              {differences.map(({ key, name: box, theirs: text, use, add }) => (
                <div key={key} className="grid gap-2">
                  <h3 className="text-sm font-semibold">{box}</h3>
                  <p className="max-h-72 overflow-y-auto rounded-md bg-muted p-3 break-words whitespace-pre-wrap" tabIndex={0} role="group" aria-label={`Their ${box}`}>
                    {text.trim() === "" ? <span className="text-muted-foreground">Nothing</span> : text}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {add && (
                      <Button type="button" size="sm" variant="outline" onClick={() => change(add)}>
                        Add it under mine
                      </Button>
                    )}
                    <Button type="button" size="sm" variant="outline" aria-label={`Use theirs: ${box}`} onClick={() => change(use)}>
                      Use theirs
                    </Button>
                  </div>
                </div>
              ))}
            </section>
          )}
          <div className="flex items-start gap-3">
            <Switch id="published" checked={words.published} aria-describedby="published-hint" onCheckedChange={(published) => change({ published })} />
            <div>
              <Label htmlFor="published">The class can see it</Label>
              <p id="published-hint" className="text-sm text-muted-foreground">
                {words.published ? "Your fellows, TAs and the staff of the track read it once you save." : "It's a draft. Only the instructors of your track see it."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy || !dirty}>
              {busy ? "Saving…" : theirs && !savedOver && differences.length > 0 ? "Save mine over theirs" : "Save"}
            </Button>
            <p role="status" className="text-sm">
              {said || (dirty ? "Not saved yet." : saved.savedAt && `Last saved ${formatClassTime(new Date(saved.savedAt))}${saved.savedBy ? ` by ${saved.savedBy}` : ""}.`)}
            </p>
          </div>
          {problem && !problem.field && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {problem.message}
            </p>
          )}
        </div>
        <section aria-labelledby="preview" className="grid content-start gap-3 rounded-lg border border-border bg-card p-5 text-card-foreground xl:sticky xl:top-24 xl:max-h-[calc(100dvh-7rem)] xl:self-start xl:overflow-y-auto" tabIndex={0}>
          <h2 id="preview" className="text-sm font-semibold text-muted-foreground">
            How it looks
          </h2>
          {isWeek && <p className="font-heading text-2xl font-semibold text-balance">{words.title.trim() ? `${name}: ${words.title}` : name}</p>}
          {words.body.trim() ? <ClassWords>{words.body}</ClassWords> : <p className="text-muted-foreground">Nothing yet.</p>}
        </section>
      </form>
    </div>
  );
}
