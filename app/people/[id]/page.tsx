import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { loadHelpUse } from "@/lib/ai/help-use";
import { loadPartnerNotice } from "@/lib/ai/partner-account";
import { getBackends } from "@/lib/ai/router-backends";
import { withViewer, viewerOf } from "@/lib/auth/session";
import { avatarSrc } from "@/lib/avatars/keys";
import { badgesOnProfile, isOnLadder } from "@/lib/badges/badges";
import { recordEventSafely } from "@/lib/events/record";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { loadHomeworkFeed } from "@/lib/homework/feed";
import { loadAgentLogs } from "@/lib/homework/load-agent-logs";
import { NO_NAME } from "@/lib/profiles/name";
import { findProfile } from "@/lib/profiles/service";
import { isHttpUrl } from "@/lib/profiles/validation";
import { canViewProfile, VISIBILITY_SHORT, type ProfileVisibility } from "@/lib/profiles/visibility";
import { ROLE_LABELS, rolesOf } from "@/lib/roles";

import { PublicProfileView } from "./profile-view";

export const metadata: Metadata = {
  title: "Profile | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

// Public profile. Signed-out visitors may open it (PUBLIC profiles). A profile the
// viewer may not see answers 404, not 403, so a hidden profile is indistinguishable
// from one that does not exist (docs/profiles.md).
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const found = await withViewer(async (session, db) => {
    const row = await findProfile(db, id);
    if (!row) return null;
    const viewer = viewerOf(session);
    if (!canViewProfile(viewer, row)) return null;
    if (row.user.status !== "ACTIVE" && !session?.user.roles.includes("STAFF")) return null;
    const isOwner = viewer?.userId === row.userId;
    if (!isOwner) {
      await recordEventSafely(db, "core.profile.viewed", {
        actorId: session?.user.id ?? null,
        subjectId: row.id,
        properties: { viewerRole: session?.user.roles[0] ?? null },
      });
    }
    // Null for everyone it isn't for, so nothing about homework leaves the server for them.
    const homework = session && (await loadHomeworkFeed(db, await loadHomeworkViewer(db, session.user), row.userId, new Date()));
    const helpUse = await loadHelpUse(db, session && session.user, row.userId, new Date(), getCodeUse);
    const agentLogs = isOwner ? await loadAgentLogs(db, homework, row.userId, new Date()) : null;
    const partnerNotice = isOwner ? await loadPartnerNotice(db, row.userId, getBackends) : null;
    return { row, isOwner, homework, helpUse, agentLogs, partnerNotice };
  });
  if (!found) notFound();

  const { row, isOwner, homework, helpUse, agentLogs, partnerNotice } = found;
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
      cohorts={user.cohortMemberships.map((m) => ({ key: m.cohort.slug, name: m.cohort.name, detail: ROLE_LABELS[m.role] }))}
      organizations={user.organizationMemberships.map((m) => ({
        key: m.organization.slug,
        name: m.organization.name,
        detail: m.title ?? "Member",
      }))}
      isOwner={isOwner}
      // Nobody else learns about a badge its owner hasn't chosen to show.
      badges={badgesOnProfile(user.badges, { isOwner, onLadder: isOnLadder(rolesOf(user), user.cohortMemberships.map(({ role }) => role)) })}
      homework={homework}
      helpUse={helpUse}
      partnerNotice={partnerNotice}
      agentLogs={agentLogs}
      visibilityNote={isOwner ? VISIBILITY_SHORT[row.visibility as ProfileVisibility] : null}
    />
  );
}
