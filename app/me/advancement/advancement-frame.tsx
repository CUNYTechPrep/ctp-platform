import Link from "next/link";
import type { ReactNode } from "react";

import { READING } from "@/components/advancement/card";
import { BadgePicture } from "@/components/ctp/fellow-badges";
import { PageHeader } from "@/components/ctp/page-header";
import { PageTabs } from "@/components/ctp/page-tabs";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { Button } from "@/components/ui/button";
import type { BadgeToSee } from "@/lib/badges/badges";
import type { AdvancementTop } from "@/lib/badges/own";
import type { AdvancementPages, AdvancementPath } from "@/lib/dashboard/advancement-pages";
import { cn } from "@/lib/utils";

export type AdvancementFrameProps = { /** The ones they have. */ pages: AdvancementPages; current: AdvancementPath; /** The badge of their level. Null for someone who was never a fellow. */ level: BadgeToSee | null };

/** Their section and the week, for the bar. */
export const SectionAndWeek = ({ top: { section, week } }: { top: AdvancementTop }) => (
  <>
    {section && <span>{section}</span>}
    {week !== null && <span>Week {week}</span>}
  </>
);

export const WriteEntry = ({ entry, size }: { entry: string; size?: "lg" }) => (
  <Button asChild size={size}>
    <Link href={entry}>Write this week&apos;s entry</Link>
  </Button>
);

/** Who sees these pages. They aren't only theirs. */
export const WhoSeesAdvancement = ({ quiet }: { quiet?: boolean }) => (
  <WhoSeesIt open quiet={quiet}>
    Your instructors and CTP staff can see this page, and your TAs see parts of it. Other fellows can&apos;t, apart from the badges you turn on and what your team sees.{" "}
    <Link href="/docs/advancement#who-sees-what" className="text-link underline underline-offset-4">
      Who sees what
    </Link>
  </WhoSeesIt>
);

/** The pages about their own advancement: the bar, the row with all of them and the page under it. `bar` is for the first one, which says where they stand. */
export function AdvancementFrame({ pages, current, level, top, bar, children }: AdvancementFrameProps & { top: AdvancementTop; bar?: ReactNode; children: ReactNode }) {
  return (
    <div>
      {bar ?? (
        <PageHeader
          art={level && <BadgePicture badge={level} className="size-11" />}
          title="Your advancement"
          facts={(top.section || top.week !== null) && <SectionAndWeek top={top} />}
          note={<WhoSeesAdvancement quiet />}
          actions={top.entry && <WriteEntry entry={top.entry} />}
        />
      )}
      <PageTabs label="Your advancement" pages={pages} current={current} />
      <div className={cn("flex flex-col gap-8", READING)}>{children}</div>
    </div>
  );
}
