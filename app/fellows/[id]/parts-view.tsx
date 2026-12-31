import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { HelpUseSection } from "@/components/homework/help-use";
import { HomeworkFeed } from "@/components/homework/homework-feed";
import { Button } from "@/components/ui/button";
import type { PrivateParts } from "@/lib/people/private-page";

/** A fellow's page for someone who doesn't decide about their level, like their TA. Each part is null for someone it isn't for. */
export function PartsView({ name, publicId, label, parts: { homework, helpUse }, now }: { name: string; publicId: string; label: string; parts: PrivateParts; now: Date }) {
  return (
    <div className="flex flex-col gap-8">
      <div>
        <PageHeader
          title={name}
          description={label}
          back={homework ? { href: "/homework/review", text: "Who turned in what" } : undefined}
          actions={
            <Button asChild variant="outline">
              <Link href={`/people/${publicId}`}>See their profile</Link>
            </Button>
          }
        />
        <WhoSeesIt>This page is private. Only staff and this fellow&apos;s TA and instructors can open it, and each of them sees only their part. The fellow has the same on their own pages.</WhoSeesIt>
      </div>
      {homework && <HomeworkFeed feed={homework} />}
      {helpUse && <HelpUseSection use={helpUse} now={now} />}
    </div>
  );
}
