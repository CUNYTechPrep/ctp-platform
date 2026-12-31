import Link from "next/link";
import type { ReactNode } from "react";

import { PagesFrame } from "@/components/ctp/pages-frame";
import { Button } from "@/components/ui/button";
import { canAny, INVITE_PERMISSIONS, TRACK_PEOPLE } from "@/lib/admin/scope";
import type { Permission, Who } from "@/lib/permissions";

const PAGES = [
  { url: "/admin/people", title: "Accounts", needs: ["people.view"] },
  { url: "/admin/tracks/web-dev", title: "Staff and teachers", needs: TRACK_PEOPLE },
  { url: "/admin/invitations/sent", title: "Invitations", needs: INVITE_PERMISSIONS },
] as const satisfies readonly { url: string; title: string; needs: readonly Permission[] }[];

/** Only for someone who may invite people. */
export const InviteButton = () => <Button asChild variant="outline"><Link href="/admin/invitations">Invite people</Link></Button>;

/** One of the pages about people, with the way to the others. They only get the way to what they may open. */
export const PeopleFrame = ({ who, current, title, description, actions, children }: { who: Who; current: (typeof PAGES)[number]["url"]; title: string; description: string; actions?: ReactNode; children: ReactNode }) => (
  <PagesFrame label="People" pages={PAGES.filter(({ needs }) => canAny(who, needs))} current={current} title={title} description={description} actions={actions}>
    {children}
  </PagesFrame>
);
