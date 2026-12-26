import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser, withViewer } from "@/lib/auth/session";
import { avatarSrc } from "@/lib/avatars/keys";
import { badgesOnProfile, isOnLadder } from "@/lib/badges/badges";
import type { ProfileVisibility } from "@/lib/profiles/visibility";

import { AvatarUploader } from "./avatar-uploader";
import { BadgeSwitches } from "./badge-switches";
import { ProfileEditor } from "./profile-editor";

export const metadata: Metadata = {
  title: "Edit your profile | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

export default async function ProfileSettingsPage() {
  const { user, profile } = await requireUser("/me/profile");
  const [rows, cohorts] = await withViewer((_session, db) =>
    Promise.all([
      db.badge.findMany({ where: { userId: user.id }, select: { kind: true, level: true, shown: true } }),
      db.cohortMembership.findMany({ where: { userId: user.id }, select: { role: true } }),
    ]),
  );
  const badges = badgesOnProfile(rows, { isOwner: true, onLadder: isOnLadder(user.roles, cohorts.map(({ role }) => role)) });
  const displayName = user.name.trim() || user.email;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Edit your profile"
        description="What the platform shows about you. Visibility decides who can see it."
        actions={
          <Button asChild variant="outline">
            <Link href={`/people/${profile.publicId}`}>View public profile</Link>
          </Button>
        }
      />
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Profile picture</CardTitle>
          <CardDescription>Shown in the header and on your profile. Only people who can see your profile see the picture. We take out where and when it was taken.</CardDescription>
        </CardHeader>
        <CardContent>
          <AvatarUploader name={displayName} currentUrl={avatarSrc({ avatarKey: profile.avatarKey })} />
        </CardContent>
      </Card>
      {badges.length > 0 ? (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>Badges</CardTitle>
            <CardDescription>Turn on the ones your profile shows. Everyone who can see your profile sees them then. This saves right away.</CardDescription>
          </CardHeader>
          <CardContent>
            <BadgeSwitches badges={badges} />
          </CardContent>
        </Card>
      ) : null}
      <Card className="max-w-4xl">
        <CardHeader>
          <CardTitle>Details</CardTitle>
          <CardDescription>Links must start with http:// or https://. Leave a field blank to hide it.</CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileEditor
            publicId={profile.publicId}
            updatedAt={profile.updatedAt.toISOString()}
            initial={{
              name: user.name,
              headline: profile.headline ?? "",
              bio: profile.bio ?? "",
              pronouns: profile.pronouns ?? "",
              location: profile.location ?? "",
              websiteUrl: profile.websiteUrl ?? "",
              linkedinUrl: profile.linkedinUrl ?? "",
              githubUrl: profile.githubUrl ?? "",
              skills: profile.skills,
              visibility: profile.visibility as ProfileVisibility,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
