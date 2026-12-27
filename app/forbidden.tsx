import Link from "next/link";
import { ShieldAlert } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { DASHBOARD } from "@/lib/auth/redirect";

// Shown by forbidden() from next/navigation (403): signed in, but the role is not allowed.
export default function Forbidden() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="You do not have access" description="This page is not open to your role." />
      <EmptyState
        icon={<ShieldAlert aria-hidden="true" />}
        title="Access is limited"
        body="If you think you should see this page, ask CTP staff."
        action={
          <Button asChild>
            <Link href={DASHBOARD}>Go to your dashboard</Link>
          </Button>
        }
      />
    </div>
  );
}
