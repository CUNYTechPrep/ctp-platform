import Link from "next/link";
import type { ReactNode } from "react";

import { MenuFrame } from "@/components/ctp/menu-frame";
import { Button } from "@/components/ui/button";

const PAGES = [
  { url: "/admin/invitations", title: "Invite" },
  { url: "/admin/invitations/sent", title: "Sent invitations" },
] as const;

/** One of the two pages about invitations, with the menu of both. */
export const InvitationsFrame = ({ current, title, description, children }: { current: (typeof PAGES)[number]["url"]; title: string; description: string; children: ReactNode }) => (
  <MenuFrame
    label="Invitations"
    folded="All invitation pages"
    pages={PAGES}
    current={current}
    title={title}
    description={description}
    actions={
      <Button asChild variant="outline">
        <Link href="/admin">Back to admin</Link>
      </Button>
    }
  >
    {children}
  </MenuFrame>
);
