import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { avatarSrc } from "@/lib/avatars/keys";
import type { ProfileVisibility } from "@/lib/profiles/visibility";

import { AvatarUploader } from "./avatar-uploader";
import { ProfileEditor } from "./profile-editor";

export const metadata: Metadata = {
  title: "Edit your profile | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

export default async function ProfileSettingsPage() {
  const { user, profile } = await requireUser("/me/profile");
  const displayName = user.name.trim() || user.email;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Edit your profile"
        description={<>What the platform shows about you. Visibility decides who can see it. Fellows pick which badges it shows on <Link href="/me/badges" className="text-link underline underline-offset-4">their dashboard</Link>.</>}
        actions={
          <Button asChild variant="outline">
            <Link href={`/people/${profile.publicId}`}>View your profile</Link>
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
