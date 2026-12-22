import type { RunnerLanguage } from "@/lib/runner/protocol";

const NAME: Record<RunnerLanguage, string> = { typescript: "TypeScript", python: "Python" };

/** Code to read, the language they turn in first and the other one folded. It never runs here. */
export function ReadCode({ drafts }: { drafts: { language: RunnerLanguage; code: string }[] }) {
  if (drafts.length === 0) return <p>They haven&apos;t changed the starting code yet.</p>;
  const block = ({ language, code }: (typeof drafts)[number]) => (
    <pre className="overflow-x-auto rounded-lg border border-border bg-muted p-4 text-sm" tabIndex={0} role="region" aria-label={`${NAME[language]} code`}>
      <code className="font-mono">{code}</code>
    </pre>
  );
  const [first, ...others] = drafts;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">{NAME[first!.language]}</p>
      {block(first!)}
      {others.map((draft) => (
        <details key={draft.language}>
          <summary className="cursor-pointer text-sm font-medium">They also have a {NAME[draft.language]} draft</summary>
          <div className="mt-3">{block(draft)}</div>
        </details>
      ))}
    </div>
  );
}
