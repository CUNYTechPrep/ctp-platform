import type { Metadata } from "next";
import { Activity, Award, ChartColumn, GraduationCap, Mail, ReceiptText, ScrollText, UserCog, Users, Wallet } from "lucide-react";

import { AppLink } from "@/components/ctp/app-link";
import { PageHeader } from "@/components/ctp/page-header";
import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { canAny, COHORT_PEOPLE, INVITE_PERMISSIONS, TRACK_FELLOWS, TRACK_PEOPLE } from "@/lib/admin/scope";

export const metadata: Metadata = {
  title: "Admin | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

const SECTIONS = [
  {
    href: "/admin/invitations",
    needs: INVITE_PERMISSIONS,
    title: "Invitations",
    body: "Invite people by email or GitHub login, choose their role and cohort, and revoke invitations that are still pending.",
    icon: Mail,
  },
  {
    href: "/admin/people",
    needs: ["people.view"],
    title: "People",
    body: "Everyone with an account: role, status and cohort, with a link to each profile and each fellow's AI help.",
    icon: Users,
  },
  {
    href: "/admin/cohorts",
    needs: COHORT_PEOPLE,
    title: "Cohorts",
    body: "When each cohort runs, which fellows are in which track, and which EPL partners work with it.",
    icon: GraduationCap,
  },
  {
    href: "/fellows",
    needs: TRACK_FELLOWS,
    title: "Fellows",
    body: "One page for each fellow: their entries, their FE level and the badges for the roles they took on.",
    icon: Award,
  },
  {
    href: "/admin/tokens",
    needs: ["tokens.view"],
    title: "AI",
    body: "What the models used, every key and its limits, the model backends, and Claude's help in the homework.",
    icon: ChartColumn,
  },
  {
    href: "/admin/tokens/billing",
    needs: ["billing.view"],
    title: "Billing",
    body: "What Workers AI and the calls to Anthropic cost this month.",
    icon: ReceiptText,
  },
  {
    href: "/platform",
    needs: ["platform.view"],
    title: "Platform",
    body: "What's failing, what's slow and what's being used, for the whole platform and for each feature.",
    icon: Activity,
  },
  {
    href: "/admin/tracks/web-dev",
    needs: TRACK_PEOPLE,
    title: "Track staff",
    body: "Who on staff manages web dev and data science fellows, and who teaches them.",
    icon: UserCog,
  },
  {
    // For everyone else it's in the menu of the AI pages.
    href: "/admin/tokens/backends",
    needs: [],
    title: "Your model backend",
    body: "The backend you own: its limit, what it used this month, and the keys that use it.",
    icon: Wallet,
  },
  {
    href: "/admin/audit",
    needs: ["audit.view"],
    title: "Audit log",
    body: "Who changed what, and when: roles, invitations, badges, homework, sections and router keys.",
    icon: ScrollText,
  },
] as const;

// Staff only. Redirects when signed out and shows the 403 page for any other role.
export default async function AdminPage() {
  const { user } = await requirePermission("/admin", "admin.open");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Admin" description="Staff tools for the engineering platform." />
      <ul className="max-w-3xl divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        {SECTIONS.filter(({ needs }) => (needs.length === 0 ? user.ownsBackend && !can(user, "tokens.view") : canAny(user, needs))).map((section) => (
          <li key={section.href} className="relative flex items-start gap-4 p-4 hover:bg-muted/60">
            <section.icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
            <div className="min-w-0">
              <h2 className="font-semibold">
                <AppLink href={section.href} className="after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                  {section.title}
                </AppLink>
              </h2>
              <p className="text-sm text-muted-foreground">{section.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
