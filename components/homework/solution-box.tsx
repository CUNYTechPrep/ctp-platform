import { ProblemText } from "@/components/homework/problem-text";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Solution } from "@/lib/homework/problem-files";

const LANGUAGES = [
  ["typescript", "TypeScript"],
  ["python", "Python"],
] as const;

/** How a problem can be solved, closed at first so it isn't on the screen by accident. Only for whoever loadSolution() lets in. */
export function SolutionBox({ solution, language }: { solution: Solution | null; /** The one to start with, like the language of the work next to it. */ language?: "typescript" | "python" }) {
  if (!solution) {
    return (
      <p className="rounded-lg border border-border bg-muted/40 p-4">
        <span className="font-semibold">Solution:</span> No solution yet.
      </p>
    );
  }
  const code = LANGUAGES.flatMap(([id, name]) => (solution[id] === null ? [] : [{ id, name, text: solution[id] }]));
  const block = ({ name, text }: (typeof code)[number]) => (
    <pre className="overflow-x-auto rounded-lg border border-border bg-muted p-4 text-sm" tabIndex={0} role="region" aria-label={`Solution in ${name}`}>
      <code className="font-mono">{text}</code>
    </pre>
  );
  return (
    <details className="min-w-0 rounded-lg border border-border bg-card p-4">
      <summary className="cursor-pointer font-semibold">Solution</summary>
      <div className="mt-3 grid min-w-0 gap-4">
        <p className="text-sm text-muted-foreground">For TAs and instructors. Fellows never see this, so close it before you share your screen.</p>
        {code.length === 1 && (
          <div className="grid min-w-0 gap-2">
            <p className="text-sm text-muted-foreground">{code[0]!.name}</p>
            {block(code[0]!)}
          </div>
        )}
        {code.length > 1 && (
          <Tabs defaultValue={code.find(({ id }) => id === language)?.id ?? code[0]!.id} className="min-w-0">
            <TabsList aria-label="Language of the solution">
              {code.map(({ id, name }) => (
                <TabsTrigger key={id} value={id}>
                  {name}
                </TabsTrigger>
              ))}
            </TabsList>
            {code.map((one) => (
              <TabsContent key={one.id} value={one.id} className="min-w-0">
                {block(one)}
              </TabsContent>
            ))}
          </Tabs>
        )}
        {solution.notes && <ProblemText>{solution.notes}</ProblemText>}
      </div>
    </details>
  );
}

/** The solution of one question, closed at first like the one above. */
export function SolutionCode({ code, summary }: { code: Partial<Record<"typescript" | "python", string>>; summary: string }) {
  return (
    <details className="min-w-0 rounded-lg border border-border bg-card p-4">
      <summary className="cursor-pointer font-semibold">{summary}</summary>
      <div className="mt-3 grid min-w-0 gap-3">
        <p className="text-sm text-muted-foreground">For TAs and instructors. Fellows never see this.</p>
        {LANGUAGES.flatMap(([id, name]) =>
          code[id] === undefined
            ? []
            : [
                <pre key={id} className="overflow-x-auto rounded-lg border border-border bg-muted p-4 text-sm" tabIndex={0} role="region" aria-label={`${summary} in ${name}`}>
                  <code className="font-mono">{code[id]}</code>
                </pre>,
              ],
        )}
      </div>
    </details>
  );
}
