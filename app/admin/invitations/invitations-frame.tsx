import type { ReactNode } from "react";

import { PagesFrame } from "@/components/ctp/pages-frame";

const PAGES = [
  { url: "/admin/invitations", title: "Invite" },
  { url: "/admin/invitations/sent", title: "Sent invitations" },
] as const;

/** One of the two pages about invitations, with the way to both. */
export const InvitationsFrame = ({ current, title, description, children }: { current: (typeof PAGES)[number]["url"]; title: string; description: string; children: ReactNode }) => (
  <PagesFrame
    label="Invitations"
    pages={PAGES}
    current={current}
    title={title}
    description={description}
    back={{ href: "/admin/people", text: "People" }}
  >
    {children}
  </PagesFrame>
);
