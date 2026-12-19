import type { Metadata } from "next";

import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadge } from "@/components/ctp/role-badge";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Your account | CTP Spring Platform",
};

export const dynamic = "force-dynamic";

export default async function MePage() {
  const { user } = await requireUser("/me");
  const displayName = user.name.trim() || user.email;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Your account" description="The account you are signed in with." />
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Signed in as</CardTitle>
          <CardDescription>Profiles arrive in the next step.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-4">
          <UserAvatar name={displayName} image={user.image} size="lg" />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-medium">{displayName}</p>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            <div>
              <RoleBadge role={user.role} />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
