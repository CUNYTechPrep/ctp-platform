import GithubSlugger from "github-slugger";
import Link from "next/link";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { isValidElement, type ReactNode } from "react";

import { docsComponents } from "@/components/docs/docs-text";
import { linkFrom } from "@/lib/dev-help/links";
import { plainText } from "@/lib/dev-help/text";

const words = (node: ReactNode): string => (typeof node === "string" || typeof node === "number" ? String(node) : Array.isArray(node) ? node.map(words).join("") : isValidElement<{ children?: ReactNode }>(node) ? words(node.props.children) : "");

/** One of the files in docs/, the way GitHub shows it: tables, code, and headings that can be linked to. HTML in it is text. */
export function DevDocText({ file, title, children }: { /** Its place in the repo, for the links in it. */ file: string; title: string; children: string }) {
  const slugger = new GithubSlugger();
  slugger.slug(plainText(title));
  const heading = (Tag: "h2" | "h3" | "h4", look: string) =>
    function Heading({ children: text }: { children?: ReactNode }) {
      return (
        <Tag id={slugger.slug(words(text))} className={look}>
          {text}
        </Tag>
      );
    };
  const { ul, ol, p, code } = docsComponents;
  const small = heading("h4", "mt-5 mb-2 scroll-mt-24 font-semibold");
  const components: Components = {
    h1: heading("h2", "mt-10 mb-3 scroll-mt-24 font-heading text-2xl font-semibold"),
    h2: heading("h2", "mt-10 mb-3 scroll-mt-24 font-heading text-2xl font-semibold"),
    h3: heading("h3", "mt-6 mb-2 scroll-mt-24 font-heading text-lg font-semibold"),
    h4: small,
    h5: small,
    h6: small,
    ul: ({ children: items }) => ul({ children: items }),
    ol: ({ children: items, start }) => ol({ children: items, start }),
    p: ({ children: text }) => p({ children: text }),
    code: ({ children: text }) => code({ children: text }),
    blockquote: ({ children: text }) => <blockquote className="my-4 border-l-4 border-border pl-4">{text}</blockquote>,
    a: ({ children: text, href = "" }) => {
      const to = linkFrom(file, href);
      const look = "font-medium text-link underline underline-offset-4 break-words";
      return to.startsWith("/") ? <Link href={to} className={look}>{text}</Link> : <a href={to} className={look}>{text}</a>;
    },
    pre: ({ children: block }) => {
      const drawn = isValidElement<{ className?: string }>(block) && block.props.className === "language-mermaid";
      return (
        <div className="my-4">
          <pre className="overflow-x-auto rounded-lg border border-border bg-muted p-4 text-sm leading-6 [&_code]:bg-transparent [&_code]:p-0" tabIndex={0} role="group" aria-label={drawn ? "Diagram, as text" : "Code"}>
            {block}
          </pre>
          {drawn && (
            <p className="mt-2 text-sm text-muted-foreground">
              This is a diagram. <a href={`https://github.com/CUNYTechPrep/ctp-platform/blob/main/${file}`} className="font-medium text-link underline underline-offset-4">GitHub draws it</a>.
            </p>
          )}
        </div>
      );
    },
    table: ({ children: rows }) => (
      <div className="my-5 overflow-x-auto rounded-lg border border-border" tabIndex={0} role="group" aria-label="Table">
        <table className="w-full text-left text-sm">{rows}</table>
      </div>
    ),
    th: ({ children: text }) => {
      const look = "border-b border-border bg-muted px-3 py-2 align-top font-semibold";
      // The corner of a table that has a name for each row is empty.
      return words(text).trim() ? <th scope="col" className={look}>{text}</th> : <td className={look} />;
    },
    td: ({ children: text }) => <td className="min-w-32 border-t border-border px-3 py-2 align-top leading-6">{text}</td>,
    hr: () => <hr className="my-8 border-border" />,
    img: ({ alt }) => <span className="text-muted-foreground">{alt}</span>,
  };
  return <Markdown remarkPlugins={[remarkGfm]} components={components}>{children}</Markdown>;
}
