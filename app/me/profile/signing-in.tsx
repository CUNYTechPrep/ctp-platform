import Link from "next/link";

import { RoleBadges } from "@/components/ctp/role-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Role } from "@/lib/roles";

type Props = {
  email: string;
  roles: readonly Role[];
  /** How they sign in, in words. Null for an account that can't. */
  signIn: string | null;
  /** For whoever signs in with GitHub and could use email links too: whether their authenticator app is connected. */
  app?: "connected" | "none";
};

/** The part of someone's own page that nobody else sees: who they are here, and how they get in. */
export function SigningIn({ email, roles, signIn, app }: Props) {
  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle id="signing-in" className="scroll-mt-20">Signing in</CardTitle>
        <CardDescription>This part isn&apos;t on your profile.</CardDescription>
      </CardHeader>
      <CardContent className="grid justify-items-start gap-4">
        <p className="max-w-full break-words">{email}</p>
        <RoleBadges roles={roles} />
        {signIn && <p>{signIn}</p>}
        {app === "none" && (
          <>
            <p className="max-w-prose">With an authenticator app you can also use a link that we email to you, for example when you can&apos;t get into GitHub.</p>
            <Button asChild variant="outline">
              <Link href="/me/authenticator">Set up an authenticator app</Link>
            </Button>
          </>
        )}
        {app === "connected" && <p className="max-w-prose">Your authenticator app is connected. Lost your phone and your backup codes, or have a new phone? Ask CTP staff to reset your app. Then connect it here again.</p>}
      </CardContent>
    </Card>
  );
}
