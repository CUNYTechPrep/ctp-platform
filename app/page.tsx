import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadge } from "@/components/ctp/role-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { isInProgram } from "@/lib/auth/program";
import { ACCOUNT_ROLES } from "@/lib/roles";

export default async function HomePage() {
  const inProgram = await isInProgram();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="CTP Engineering Platform"
        description="The CUNY Tech Prep engineering platform for fellows, mentors, alumni, staff and employer partners."
        actions={
          inProgram && (
            <Button asChild variant="outline">
              <Link href="/docs/design-system">Design system</Link>
            </Button>
          )
        }
      />
      <div className="grid gap-6 md:grid-cols-2">
        {inProgram && (
          <Card>
            <CardHeader>
              <CardTitle>Design system</CardTitle>
              <CardDescription>Every component, colour and size of type, with what each one is for.</CardDescription>
            </CardHeader>
            <CardFooter>
              <Button asChild variant="secondary">
                <Link href="/docs/design-system">Open the design system</Link>
              </Button>
            </CardFooter>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Roles</CardTitle>
            <CardDescription>An account can have several roles. Each role keeps its colour across the whole platform.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {ACCOUNT_ROLES.map((role) => (
              <RoleBadge key={role} role={role} />
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
