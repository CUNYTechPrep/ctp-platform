import type { ReactNode } from "react";

import { MenuFrame } from "@/components/ctp/menu-frame";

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
    back={{ href: "/admin", text: "Admin" }}
  >
    {children}
  </MenuFrame>
);
