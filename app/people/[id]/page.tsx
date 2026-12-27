import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { withViewer } from "@/lib/auth/session";
import { avatarSrc } from "@/lib/avatars/keys";
import { badgesOnProfile } from "@/lib/badges/badges";
import { recordEventSafely } from "@/lib/events/record";
import { openProfile, privatePageFor } from "@/lib/people/private-page";
import { NO_NAME } from "@/lib/profiles/name";
import { isHttpUrl } from "@/lib/profiles/validation";
import { VISIBILITY_SHORT, type ProfileVisibility } from "@/lib/profiles/visibility";
import { TRACK_LABELS } from "@/lib/permissions";
import { ROLE_LABELS, rolesOf } from "@/lib/roles";
import { TERM_LABELS, TERMS, trackIn } from "@/lib/semesters";

import { PublicProfileView } from "./profile-view";

export const metadata: Metadata = {
  title: "Profile | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

// Public profile. Signed-out visitors may open it (PUBLIC profiles). A profile the
// viewer may not see answers 404, not 403, so a hidden profile is indistinguishable
// from one that does not exist (docs/profiles.md).
//
// Only what other people can see is loaded here, for the owner too. Private things go on
// the dashboard (/me), and for the people who look after a fellow on /people/[id]/private.
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const found = await withViewer(async (session, db) => {
    const reader = session && session.user;
    const row = await openProfile(db, reader, id);
    if (!row) return null;
    const isOwner = reader?.id === row.userId;
    if (!isOwner) {
      await recordEventSafely(db, "core.profile.viewed", {
        actorId: session?.user.id ?? null,
        subjectId: row.id,
        properties: { viewerRole: session?.user.roles[0] ?? null },
      });
    }
    return { row, isOwner, privatePage: await privatePageFor(db, reader, row.userId, new Date()) };
  });
  if (!found) notFound();

  const { row, isOwner, privatePage } = found;
  const { user } = row;
  // Values are validated on save; only http(s) links are rendered anyway.
  const links = [
    { label: "Website", href: row.websiteUrl },
    { label: "LinkedIn", href: row.linkedinUrl },
    { label: "GitHub", href: row.githubUrl },
  ].filter((link): link is { label: string; href: string } => link.href !== null && isHttpUrl(link.href));

  return (
    <PublicProfileView
      name={user.name.trim() || NO_NAME}
      roles={rolesOf(user)}
      headline={row.headline}
      pronouns={row.pronouns}
      location={row.location}
      bio={row.bio}
      avatarSrc={avatarSrc({ avatarKey: row.avatarKey })}
      skills={row.skills}
      links={links}
      cohorts={user.cohortMemberships.map((m) => ({ key: m.cohort.slug, name: m.cohort.name, detail: [ROLE_LABELS[m.role], ...TERMS.flatMap((term) => trackIn(m, term) ? `${TERM_LABELS[term]}: ${TRACK_LABELS[trackIn(m, term)!]}` : [])].join(", ") }))}
      organizations={user.organizationMemberships.map((m) => ({
        key: m.organization.slug,
        name: m.organization.name,
        detail: m.title ?? "Member",
      }))}
      isOwner={isOwner}
      // The owner sees the page as others do, so without the ones they haven't chosen to show.
      badges={badgesOnProfile(user.badges, { isOwner: false, onLadder: false })}
      privatePage={privatePage === null ? null : { href: `/people/${row.publicId}/private`, text: privatePage }}
      visibilityNote={isOwner ? VISIBILITY_SHORT[row.dropped ? "PRIVATE" : (row.visibility as ProfileVisibility)] : null}
    />
  );
}
