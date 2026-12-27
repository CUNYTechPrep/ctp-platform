import Link from "next/link";
import type { ComponentProps } from "react";

import { DrawingDemo, HintsDemo, InterviewerDemo, OneChatDemo } from "@/components/docs/demos";
import { Stories } from "@/components/docs/story-examples";
import { ColorTokens, RoleColors, TypeScale } from "@/components/docs/tokens";
import { ExcuseExample, GridExample, StatusList } from "@/components/docs/examples";

function TextLink({ href = "", ...rest }: ComponentProps<"a">) {
  const look = "font-medium text-link underline underline-offset-4";
  return href.startsWith("/") ? <Link href={href} className={look} {...rest} /> : <a href={href} className={look} {...rest} />;
}

/** How a help page looks, and the examples it can use by name. */
export const docsComponents = {
  h2: (props: ComponentProps<"h2">) => <h2 className="mt-10 mb-3 scroll-mt-24 font-heading text-2xl font-semibold" {...props} />,
  h3: (props: ComponentProps<"h3">) => <h3 className="mt-6 mb-2 scroll-mt-24 font-heading text-lg font-semibold" {...props} />,
  p: (props: ComponentProps<"p">) => <p className="my-3 leading-7" {...props} />,
  ul: (props: ComponentProps<"ul">) => <ul className="my-3 grid list-disc gap-1.5 pl-6 leading-7" {...props} />,
  ol: (props: ComponentProps<"ol">) => <ol className="my-3 grid list-decimal gap-1.5 pl-6 leading-7" {...props} />,
  code: (props: ComponentProps<"code">) => <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm" {...props} />,
  a: TextLink,
  StatusList,
  GridExample,
  ExcuseExample,
  HintsDemo,
  DrawingDemo,
  InterviewerDemo,
  OneChatDemo,
  Stories,
  ColorTokens,
  RoleColors,
  TypeScale,
};
