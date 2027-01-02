/// <reference types="vite/types/importMeta.d.ts" />
"use client";

import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { ExampleLinks } from "@/components/ctp/app-link";
import { ShowCode } from "@/components/dev-help/show-code";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { examplesFrom, oneAtATime, type Example, type StoryFile } from "@/lib/stories/story";

// The stories that the design system pages can show (content/dev-help/design).
// The ones with "!" are left out: they save to the platform, ask it for something, or
// sign people out, and the people in them are made up. lib/stories/shown.test.ts
// checks that no story here can do that, and that each one has its explanation.
const FILES = import.meta.glob<StoryFile>([
  "/components/ui/*.stories.tsx",
  "/components/ctp/*.stories.tsx",
  "/components/homework/*.stories.tsx",
  "!/components/ctp/keep-signed-in.stories.tsx",
  "!/components/ctp/page-speed.stories.tsx",
  "!/components/ctp/sample-notice.stories.tsx",
  "!/components/ctp/site-header.stories.tsx",
  "!/components/ctp/user-menu.stories.tsx",
  "!/components/homework/answer.stories.tsx",
  "!/components/homework/excuse-requests.stories.tsx",
  "!/components/homework/kept-answer.stories.tsx",
  "!/components/homework/latest-work.stories.tsx",
  "!/components/homework/publish-button.stories.tsx",
  "!/components/homework/quiz-control.stories.tsx",
  "!/components/homework/resync-button.stories.tsx",
  "!/components/homework/schedule-table.stories.tsx",
  "!/components/homework/share-flag.stories.tsx",
]);

const load = new Map(Object.entries(FILES).map(([path, get]) => [path.replace(/^.*\/|\.stories\.tsx$/g, ""), get]));

const Failed = () => <p className="text-sm text-muted-foreground">This example can&apos;t be shown. Reload the page to try again.</p>;

/** One broken example leaves the others alone. */
class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <Failed /> : this.props.children;
  }
}

/** Links in an example go nowhere, because the people and the homework in it don't exist. */
function OneExample({ example: { name, about, code, Show, prepare } }: { example: Example }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const clean = prepare();
    setReady(true);
    return clean;
  }, [prepare]);
  return (
    <div className="grid min-w-0 gap-3">
      {about && <p className="max-w-prose text-muted-foreground">{about}</p>}
      <div onClickCapture={(event) => (event.target as Element).closest("a[href]") && event.preventDefault()} onSubmit={(event) => event.preventDefault()} className="min-w-0">
        <ExampleLinks>{ready && <Show />}</ExampleLinks>
      </div>
      {code && <ShowCode name={name} code={code} />}
    </div>
  );
}

function Examples({ id, file }: { id: string; file: StoryFile }) {
  const examples = useMemo(() => examplesFrom(file), [file]);
  const [picked, setPicked] = useState(examples[0]?.id);
  if (!oneAtATime(file, examples)) {
    return examples.map((example) => (
      <div key={example.id} className="grid min-w-0 gap-2">
        {examples.length > 1 && <h3 className="text-sm text-muted-foreground">{example.name}</h3>}
        <Safe>
          <OneExample example={example} />
        </Safe>
      </div>
    ));
  }
  const shown = examples.find((example) => example.id === picked);
  return (
    <>
      {examples.length > 1 && (
        <div className="grid max-w-xs gap-2">
          <Label htmlFor={`${id}-example`}>Example</Label>
          <Select value={picked} onValueChange={setPicked}>
            <SelectTrigger id={`${id}-example`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {examples.map((example) => (
                <SelectItem key={example.id} value={example.id}>
                  {example.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {shown && (
        <Safe key={shown.id}>
          <OneExample example={shown} />
        </Safe>
      )}
    </>
  );
}

/** The stories of one component, by the name of its file: `<Stories of="button" />`. They load when they're nearly in view. */
export function Stories({ of }: { of: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<StoryFile | "failed" | null>(null);
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        seen.disconnect();
        const get = load.get(of);
        if (!get) return setFile("failed");
        get().then(setFile, () => setFile("failed"));
      },
      { rootMargin: "400px" },
    );
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, [of]);
  return (
    <div ref={box} data-stories={of} aria-busy={file === null} className="my-5 grid min-w-0 gap-4 rounded-lg border border-border p-4 sm:p-6">
      {file === null ? <div className="h-24" /> : file === "failed" ? <Failed /> : <Examples id={of} file={file} />}
    </div>
  );
}
