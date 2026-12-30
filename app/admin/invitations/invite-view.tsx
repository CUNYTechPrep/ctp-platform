import { PageHeader } from "@/components/ctp/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { EmailableInvitation } from "@/lib/invitations/service";
import type { Who } from "@/lib/permissions";
import type { Role } from "@/lib/roles";
import { isTeachingRole } from "@/lib/teaching";

import { EmailInvitations } from "./email-invitations";
import { ImportForm } from "./import-form";
import { InvitationForm } from "./invitation-form";

export type InviteViewProps = {
  /** Open invitations that staff can email. */
  emailable: EmailableInvitation[];
  /** The roles that the one who looks can invite people for. */
  gives: readonly Role[];
  /** What they may do. */
  actor: Who;
  options: { cohorts: { id: string; name: string }[]; organizations: { id: string; name: string }[] };
};

/** Where staff create invitations and email them. */
export function InviteView({ emailable, options, gives, actor }: InviteViewProps) {
  return (
    <div>
      <PageHeader back={{ href: "/admin/people", text: "People" }} title="Invite people" description="Only people with an invitation can sign in. It gives them their role the first time. Every create, email and revoke is recorded in the audit log." />
      <div className="grid min-w-0 gap-8">
        <Card>
          <CardHeader>
            <CardTitle>Create an invitation</CardTitle>
            <CardDescription>For one person, or for everyone in a CSV file. This sends no email.</CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="one">
              <TabsList>
                <TabsTrigger value="one">One person</TabsTrigger>
                <TabsTrigger value="csv">From a CSV file</TabsTrigger>
              </TabsList>
              <TabsContent value="one" className="pt-4">
                <InvitationForm cohorts={options.cohorts} organizations={options.organizations} gives={gives} actor={actor} />
              </TabsContent>
              <TabsContent value="csv" className="pt-4">
                <ImportForm cohorts={options.cohorts} organizations={options.organizations} gives={gives.filter((role) => !isTeachingRole(role))} />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Email invitations</CardTitle>
            <CardDescription>
              Choose who gets an email with their sign-in link. Fellows and staff get a link to the sign-in page, because they use GitHub.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EmailInvitations invitations={emailable} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
