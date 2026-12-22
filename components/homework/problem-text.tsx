import Markdown from "react-markdown";

import { cn } from "@/lib/utils";

/** A problem's markdown. HTML in it is shown as text, never run. */
export function ProblemText({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("grid max-w-prose content-start gap-4", className)}>
      <Markdown
        components={{
          h1: ({ children: text }) => <h2 className="font-heading text-xl font-semibold">{text}</h2>,
          h2: ({ children: text }) => <h2 className="font-heading text-xl font-semibold">{text}</h2>,
          h3: ({ children: text }) => <h3 className="font-heading text-lg font-semibold">{text}</h3>,
          ul: ({ children: items }) => <ul className="grid list-disc gap-1.5 pl-6">{items}</ul>,
          ol: ({ children: items, start }) => <ol start={start} className="grid list-decimal gap-1.5 pl-6">{items}</ol>,
          a: ({ children: text, href }) => (
            <a href={href} className="font-medium text-primary underline underline-offset-4" target="_blank" rel="noreferrer">
              {text}
            </a>
          ),
          pre: ({ children: code }) => (
            <pre className="overflow-x-auto rounded-md border border-border bg-muted p-3 text-sm [&_code]:bg-transparent [&_code]:p-0" tabIndex={0}>
              {code}
            </pre>
          ),
          code: ({ children: code }) => <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.9em]">{code}</code>,
          img: () => null,
        }}
      >
        {children}
      </Markdown>
    </div>
  );
}
