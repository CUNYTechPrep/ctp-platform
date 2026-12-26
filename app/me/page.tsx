import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadge } from "@/components/ctp/role-badge";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { avatarSrc } from "@/lib/avatars/keys";

export const metadata: Metadata = {
  title: "Your account | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

export default async function MePage() {
  const { user, profile } = await requireUser("/me");
  const displayName = user.name.trim() || user.email;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Your account" description="The account you are signed in with, and your profile." />
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Signed in as</CardTitle>
          <CardDescription>Your profile is what other members see. Your account is how you sign in.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-4">
          <UserAvatar name={displayName} image={avatarSrc({ avatarKey: profile.avatarKey }, user.image)} size="lg" />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-medium">{displayName}</p>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            <div>
              <RoleBadge role={user.role} />
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/me/profile">Edit your profile</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/people/${profile.publicId}`}>View your public profile</Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
