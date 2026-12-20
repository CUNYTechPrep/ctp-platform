import type { Metadata } from "next";
import { Users } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { requirePlatformUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Directory | CTP Spring Platform",
};

// Platform only: signed-in users who are not GUEST. Placeholder until the profiles step.
export default async function DirectoryPage() {
  await requirePlatformUser("/directory");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Directory" description="Members of the spring platform, by role." />
      <EmptyState
        icon={<Users aria-hidden="true" />}
        title="The directory is not built yet"
        body="Profiles and the member directory arrive in a later step."
      />
    </div>
  );
}
