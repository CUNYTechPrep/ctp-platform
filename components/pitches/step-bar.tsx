import type { ReactNode, Ref } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { BarDue, TopBar } from "@/components/ctp/top-bar";
import { stepsOfBar, type Along, type Step } from "@/lib/pitches/steps";

import type { StepProps } from "./use-ranking";

type Props = Pick<StepProps, "flow" | "title" | "weekHref"> & {
  here: Step;
  along: Along;
  /** Until when, in a few words. */
  due?: string;
  /** More about this homework, like that it's late. */
  facts?: ReactNode;
  /** What to do on this step. */
  says: ReactNode;
  lead?: { word: string; text: ReactNode };
  note?: ReactNode;
  /** The one thing to do next. */
  next?: ReactNode;
  /** To move the focus to the title, when what they pressed is gone. */
  titleRef?: Ref<HTMLHeadingElement>;
};

/** The bar on every step: where they are, the way to the other steps, and what's next. */
export const StepBar = ({ flow, title, weekHref, here, along, due, facts, says, lead, note, next, titleRef }: Props) => (
  <TopBar
    line={{ label: title, steps: stepsOfBar(flow, here, along) }}
    facts={
      <>
        <AppLink href={weekHref} className="font-medium text-link hover:underline hover:underline-offset-4">
          Back to Week {flow.week}
        </AppLink>
        {facts}
        {due && <BarDue>{due}</BarDue>}
      </>
    }
    title={says}
    titleRef={titleRef}
    lead={lead}
    note={note}
    actions={next}
  />
);

/** What to do next, at the end of a step on a phone. The bar has it on a wider screen, and is too far up on a small one. */
export const NextOnPhone = ({ children }: { children: ReactNode }) => <div className="grid gap-2 sm:hidden">{children}</div>;
export const ONLY_WIDE = "max-sm:hidden";
