import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadge } from "@/components/ctp/role-badge";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { withViewer, viewerOf } from "@/lib/auth/session";
import { avatarSrc } from "@/lib/avatars/keys";
import { findProfileBySlug } from "@/lib/profiles/service";
import { isValidSlug } from "@/lib/profiles/slug";
import { isHttpUrl } from "@/lib/profiles/validation";
import { canViewProfile, VISIBILITY_SHORT, type ProfileVisibility } from "@/lib/profiles/visibility";
import { ROLE_LABELS } from "@/lib/roles";

export const metadata: Metadata = {
  title: "Profile | CTP Spring Platform",
};

export const dynamic = "force-dynamic";

// Public profile. Signed-out visitors may open it (PUBLIC profiles). A profile the
// viewer may not see answers 404, not 403, so a hidden profile is indistinguishable
// from one that does not exist (docs/profiles.md).
export default async function PersonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isValidSlug(slug)) notFound();

  const found = await withViewer(async (session, db) => {
    const row = await findProfileBySlug(db, slug);
    if (!row) return null;
    const viewer = viewerOf(session);
    if (!canViewProfile(viewer, row)) return null;
    if (row.user.status !== "ACTIVE" && session?.user.role !== "STAFF") return null;
    return { row, isOwner: viewer?.userId === row.userId };
  });
  if (!found) notFound();

  const { row, isOwner } = found;
  const { user } = row;
  // Values are validated on save; only http(s) links are rendered anyway.
  const links = [
    { label: "Website", href: row.websiteUrl },
    { label: "LinkedIn", href: row.linkedinUrl },
    { label: "GitHub", href: row.githubUrl },
  ].filter((link): link is { label: string; href: string } => link.href !== null && isHttpUrl(link.href));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={user.name}
        description={row.headline ?? undefined}
        actions={
          isOwner ? (
            <Button asChild variant="outline">
              <Link href="/me/profile">Edit your profile</Link>
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <CardHeader>
            <CardTitle>About</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-4">
              <UserAvatar name={user.name} image={avatarSrc({ avatarKey: row.avatarKey })} size="xl" />
              <div className="flex flex-col gap-2">
                <RoleBadge role={user.role} />
                <p className="text-sm text-muted-foreground">
                  {[row.pronouns, row.location].filter(Boolean).join(" · ") || "No pronouns or location added"}
                </p>
              </div>
            </div>
            {row.bio ? <p className="whitespace-pre-line text-pretty">{row.bio}</p> : <p className="text-muted-foreground">No bio yet.</p>}
            {row.skills.length > 0 ? (
              <section aria-labelledby="skills-heading" className="flex flex-col gap-2">
                <h2 id="skills-heading" className="font-heading text-base font-semibold">Skills</h2>
                <ul className="flex flex-wrap gap-2">
                  {row.skills.map((skill) => (
                    <li key={skill}>
                      <Badge variant="secondary">{skill}</Badge>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {links.length > 0 ? (
              <section aria-labelledby="links-heading" className="flex flex-col gap-2">
                <h2 id="links-heading" className="font-heading text-base font-semibold">Links</h2>
                <ul className="flex flex-col gap-1 text-sm">
                  {links.map((link) => (
                    <li key={link.label}>
                      <a href={link.href} className="text-primary underline-offset-4 hover:underline" rel="noopener noreferrer nofollow">
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Cohorts and organizations</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            {user.cohortMemberships.length === 0 && user.organizationMemberships.length === 0 ? (
              <p className="text-muted-foreground">No cohort or organization on record.</p>
            ) : null}
            {user.cohortMemberships.map((m) => (
              <div key={m.cohort.slug}>
                <p className="font-medium">{m.cohort.name}</p>
                <p className="text-muted-foreground">{ROLE_LABELS[m.role]}</p>
              </div>
            ))}
            {user.organizationMemberships.map((m) => (
              <div key={m.organization.slug}>
                <p className="font-medium">{m.organization.name}</p>
                <p className="text-muted-foreground">{m.title ?? "Member"}</p>
              </div>
            ))}
            {isOwner ? (
              <p className="border-t border-border pt-4 text-muted-foreground">
                Visible to {VISIBILITY_SHORT[row.visibility as ProfileVisibility]}.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
