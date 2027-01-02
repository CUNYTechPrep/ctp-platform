"use client";

import { Check, X } from "lucide-react";
import { useId, useState } from "react";
import Markdown from "react-markdown";

import { CodeRunner } from "@/components/homework/code-runner";
import { ProblemText } from "@/components/homework/problem-text";
import { SolutionCode } from "@/components/homework/solution-box";
import { Badge } from "@/components/ui/badge";
import type { Results } from "@/lib/homework/question-keys";
import { answeredCount, isRight, languageOf, languagesOf, scoreInWords, type ChoiceQuestion, type CodeQuestion, type KeyPart, type Question, type Replies, type Reply } from "@/lib/homework/questions";
import type { Runner } from "@/lib/runner/client";
import { cn } from "@/lib/utils";

/** What the page needs for a set of questions. */
export type QuestionsOnPage = {
  questions: Question[];
  replies: Replies;
  /** How they did. Null while it can still change. */
  results: Results | null;
  testsFolded: boolean;
  /** For a TA or an instructor who looks at it. It's hidden until they ask, because their screen may be up in class. */
  staffKey?: KeyPart[] | null;
};

/** An option can have code in it, or a line break. */
function OptionText({ children }: { children: string }) {
  return (
    <span className="grid min-w-0 gap-2 break-words">
      <Markdown
        components={{
          p: ({ children: text }) => <span className="block">{text}</span>,
          pre: ({ children: code }) => <span className="block rounded-md border border-border bg-muted p-2 text-sm break-words whitespace-pre-wrap [&_code]:bg-transparent [&_code]:p-0">{code}</span>,
          code: ({ children: code }) => <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.9em]">{code}</code>,
          img: () => null,
          a: ({ children: text }) => <>{text}</>,
        }}
      >
        {children}
      </Markdown>
    </span>
  );
}

function Choices({ question, reply, part, readOnly, labelledBy, onChange }: { question: ChoiceQuestion; reply: Reply | undefined; part: KeyPart | undefined; readOnly: boolean; labelledBy: string; onChange: (reply: Reply) => void }) {
  const name = useId();
  const picked = reply?.picked ?? [];
  return (
    <div role={question.several ? "group" : "radiogroup"} aria-labelledby={labelledBy} className="grid gap-2">
      {question.several && <p className="text-sm text-muted-foreground">More than one is right. Pick all of them.</p>}
      {question.options.map((option, index) => {
        const isPicked = picked.includes(index);
        const right = part?.right?.includes(index);
        return (
          <label key={option} className={cn("flex min-w-0 items-start gap-3 rounded-lg border border-border p-3", !readOnly && "cursor-pointer hover:bg-muted/60", isPicked && "border-primary", right && "border-success")}>
            <input
              type={question.several ? "checkbox" : "radio"}
              name={name}
              checked={isPicked}
              disabled={readOnly}
              onChange={() => onChange({ picked: question.several ? (isPicked ? picked.filter((one) => one !== index) : [...picked, index].sort((a, b) => a - b)) : [index] })}
              className="mt-1 size-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            />
            <span className="min-w-0 flex-1">
              <OptionText>{option}</OptionText>
            </span>
            {right && <span className="shrink-0 text-sm font-medium text-success">Right answer</span>}
          </label>
        );
      })}
    </div>
  );
}

function CodeAnswer({ question, number, reply, readOnly, testsFolded, makeRunner, onChange }: { question: CodeQuestion; number: number; reply: Reply | undefined; readOnly: boolean; testsFolded: boolean; makeRunner?: () => Runner; onChange: (reply: Reply) => void }) {
  const languages = languagesOf(question);
  const [now, setNow] = useState<Reply>({ language: languageOf(question, reply), code: reply?.code ?? {} });
  const change = (next: Reply) => {
    setNow(next);
    onChange(next);
  };
  const name = (language: (typeof languages)[number]) => question.starters[language]?.functionName ?? "";
  const start = (language: (typeof languages)[number]) => reply?.code?.[language] ?? question.starters[language]?.code ?? "";
  return (
    <CodeRunner
      languages={languages}
      initialLanguage={now.language}
      initialDrafts={{ typescript: start("typescript"), python: start("python") }}
      tests={{ function: { typescript: name("typescript"), python: name("python") }, params: question.params, tests: question.tests }}
      testsFolded={testsFolded}
      readOnly={readOnly}
      label={`Your code for question ${number}`}
      resultsLabel={`Results for question ${number}`}
      makeRunner={makeRunner}
      onChange={(text, language) => change({ language, code: { ...now.code, [language]: text } })}
      onLanguageChange={(language) => change({ ...now, language })}
    />
  );
}

/** The questions of a set, to answer or to read. `answerKey` is for whoever may see it, and marks each one. */
export function QuestionSet({ questions, replies, answerKey, readOnly, testsFolded = false, showUnanswered = true, makeRunner, headings: Heading = "h2", onChange }: { questions: Question[]; replies: Replies; answerKey: KeyPart[] | null; readOnly: boolean; testsFolded?: boolean; /** Off where nobody has answered, like a preview. */ showUnanswered?: boolean; makeRunner?: () => Runner; /** One level below the heading it stands under. */ headings?: "h2" | "h3"; onChange?: (changed: Replies) => void }) {
  const id = useId();
  const [current, setCurrent] = useState(replies);
  const change = (number: number, reply: Reply) => {
    setCurrent((before) => ({ ...before, [number]: reply }));
    onChange?.({ [number]: reply });
  };
  return (
    <ol className="grid min-w-0 gap-8">
      {questions.map((question, index) => {
        const number = index + 1;
        const reply = current[number];
        const part = answerKey?.[index];
        const right = showUnanswered ? isRight(question, reply, part) : null;
        const heading = `${id}-${number}`;
        return (
          <li key={number} className="grid min-w-0 gap-4 border-t border-border pt-6 first:border-t-0 first:pt-0">
            <div className="flex flex-wrap items-center gap-3">
              <Heading id={heading} className="font-heading text-lg font-semibold">
                Question {number}
              </Heading>
              {right !== null && (
                <Badge variant="outline" className={right ? "border-success text-success" : "border-destructive text-destructive"}>
                  {right ? <Check className="mr-1 size-3.5" aria-hidden="true" /> : <X className="mr-1 size-3.5" aria-hidden="true" />}
                  {right ? "Right" : (reply?.picked ?? []).length === 0 ? "No answer" : "Not right"}
                </Badge>
              )}
            </div>
            <ProblemText>{question.prompt}</ProblemText>
            {question.type === "choice" ? (
              <Choices question={question} reply={reply} part={part} readOnly={readOnly} labelledBy={heading} onChange={(next) => change(number, next)} />
            ) : (
              <CodeAnswer question={question} number={number} reply={replies[number]} readOnly={readOnly} testsFolded={testsFolded} makeRunner={makeRunner} onChange={(next) => change(number, next)} />
            )}
            {part?.solution && <SolutionCode code={part.solution} summary={`Solution to question ${number}`} />}
            {part?.why && (
              <div className="grid gap-1 rounded-lg border border-border bg-muted/40 p-4">
                <p className="text-sm font-semibold">Why</p>
                <ProblemText>{part.why}</ProblemText>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** How far they are, or how they did. */
export function QuestionStatus({ questions, replies, results, closed }: Pick<QuestionsOnPage, "questions" | "replies" | "results"> & { closed: boolean }) {
  if (results)
    return (
      <p role="status" className="rounded-lg border border-border bg-card p-4 font-semibold">
        {results === "waiting" ? "You'll see how you did once every section is done with this." : scoreInWords(results.score)}
      </p>
    );
  if (closed) return null;
  const answered = answeredCount(questions, replies);
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {answered === questions.length ? "All of them have an answer." : `${answered} of ${questions.length} answered.`}
    </p>
  );
}
