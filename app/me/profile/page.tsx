import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { hasApp } from "@/lib/auth/authenticator";
import { canUseBoth, signInWords } from "@/lib/auth/policy";
import { requireUser, withViewer } from "@/lib/auth/session";
import { avatarSrc } from "@/lib/avatars/keys";
import { hasPage, loadDashboard } from "@/lib/dashboard/pages";
import type { ProfileVisibility } from "@/lib/profiles/visibility";

import { AvatarUploader } from "./avatar-uploader";
import { ProfileIntro } from "./intro";
import { ProfileEditor } from "./profile-editor";
import { SigningIn } from "./signing-in";

export const metadata: Metadata = {
  title: "Your profile | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

/** The one page about themselves: what others see of them, to change it, and how they sign in. */
export default async function ProfileSettingsPage() {
  const { user, profile } = await requireUser("/me/profile");
  // The same rule as the dashboard's own menu, so the link always leads to a page they have.
  const { badges, connected } = await withViewer(async (_session, db) => ({ badges: hasPage((await loadDashboard(db, user, new Date())).pages, "/me/advancement"), connected: await hasApp(db, user.id) }));
  const displayName = user.name.trim() || user.email;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Your profile"
        description={<ProfileIntro badges={badges} />}
        actions={
          <Button asChild variant="outline">
            <Link href={`/people/${profile.publicId}`}>See it the way others do</Link>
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
      <SigningIn email={user.email} roles={user.roles} signIn={signInWords(user.roles, user.githubLogin, connected)} app={canUseBoth(user.roles) ? (connected ? "connected" : "none") : undefined} />
    </div>
  );
}
