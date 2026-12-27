import Link from "next/link";
import type { ReactNode } from "react";

import { MenuFrame } from "@/components/ctp/menu-frame";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { Button } from "@/components/ui/button";
import type { DashboardPages, DashboardPath } from "@/lib/dashboard/pages";

export type DashboardFrameProps = { publicId: string; /** The ones they have. */ pages: DashboardPages; current: DashboardPath };

/** Everything that's private to the person who's signed in, a page for each part. What others see of them is on their profile. */
export function DashboardFrame({ publicId, pages, current, children }: DashboardFrameProps & { children: ReactNode }) {
  return (
    <MenuFrame
      label="Your dashboard"
      folded="All of your dashboard"
      pages={pages}
      current={current}
      title="Your dashboard"
      actions={
        <>
          <Button asChild variant="outline">
            <Link href={`/people/${publicId}`}>See your profile</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/me/profile">Edit your profile</Link>
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-8">
        <WhoSeesIt>Only you can open this page. What other people see about you is on your profile.</WhoSeesIt>
        {children}
      </div>
    </MenuFrame>
  );
}
