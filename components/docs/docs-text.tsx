import Link from "next/link";
import type { ComponentProps } from "react";

import { DrawingDemo, HintsDemo, InterviewerDemo, OneChatDemo } from "@/components/docs/demos";
import { LadderTable } from "@/components/advancement/rubric";
import { ExcuseExample, GridExample, StatusList } from "@/components/docs/examples";
import { ScrollFrame } from "@/components/docs/scroll-frame";

function TextLink({ href = "", ...rest }: ComponentProps<"a">) {
  const look = "font-medium text-link underline underline-offset-4 wrap-anywhere";
  return href.startsWith("/") ? <Link href={href} className={look} {...rest} /> : <a href={href} className={look} {...rest} />;
}

/** How a help page looks, and the examples it can use by name. */
export const docsComponents = {
  h2: (props: ComponentProps<"h2">) => <h2 className="mt-10 mb-3 scroll-mt-24 font-heading text-2xl font-semibold" {...props} />,
  h3: (props: ComponentProps<"h3">) => <h3 className="mt-6 mb-2 scroll-mt-24 font-heading text-lg font-semibold" {...props} />,
  p: (props: ComponentProps<"p">) => <p className="my-3 leading-7 wrap-anywhere" {...props} />,
  ul: (props: ComponentProps<"ul">) => <ul className="my-3 grid grid-cols-1 list-disc gap-1.5 pl-6 leading-7 wrap-anywhere" {...props} />,
  ol: (props: ComponentProps<"ol">) => <ol className="my-3 grid grid-cols-1 list-decimal gap-1.5 pl-6 leading-7 wrap-anywhere" {...props} />,
  code: (props: ComponentProps<"code">) => <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm wrap-anywhere" {...props} />,
  pre: ({ children }: ComponentProps<"pre">) => (
    <ScrollFrame label="Code" className="bg-muted">
      <pre className="w-max p-4 text-sm leading-6 [&_code]:bg-transparent [&_code]:p-0">{children}</pre>
    </ScrollFrame>
  ),
  table: (props: ComponentProps<"table">) => (
    <ScrollFrame label="Table">
      <table className="w-full text-left text-sm" {...props} />
    </ScrollFrame>
  ),
  th: (props: ComponentProps<"th">) => <th scope="col" className="border-b border-border bg-muted px-3 py-2 align-top font-semibold" {...props} />,
  td: (props: ComponentProps<"td">) => <td className="min-w-32 border-t border-border px-3 py-2 align-top leading-6" {...props} />,
  a: TextLink,
  LadderTable,
  StatusList,
  GridExample,
  ExcuseExample,
  HintsDemo,
  DrawingDemo,
  InterviewerDemo,
  OneChatDemo,
};
