"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { HelpIcon } from "@/components/ctp/help-icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { grantRefusal } from "@/lib/admin/scope";
import { extrasOf, NO_EXTRAS, type GrantExtras } from "@/lib/invitations/extras";
import { checkInvitationTarget } from "@/lib/invitations/policy";
import {
  EXPIRY_DEFAULT_DAYS,
  invitationSchema,
  normalizeEmailInput,
  normalizeGithubInput,
  type InvitationFormInput,
  type InvitationInput,
} from "@/lib/invitations/schema";
import type { AccountFound } from "@/lib/invitations/service";

import { AddRole, type RoleToAdd } from "./add-role";
import type { Who } from "@/lib/permissions";
import { ROLES, type Role } from "@/lib/roles";

import { ExtrasInForm } from "./extras-fields";
import { GrantFields, type Option } from "./grant-fields";

// Create-invitation form. Live hints come from checkInvitationTarget (the same
// rule the server applies): a blocking problem disables submit, a warning does
// not. The server validates again with invitationSchema.
export function InvitationForm({ cohorts, organizations, gives = ROLES, actor }: { /** The one who invites. */ actor: Who; cohorts: Option[]; organizations: Option[]; /** The roles they can pick from. */ gives?: readonly Role[] }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [roleToAdd, setRoleToAdd] = useState<RoleToAdd | null>(null);
  const form = useForm<InvitationFormInput, unknown, InvitationInput>({
    resolver: zodResolver(invitationSchema),
    mode: "onTouched",
    defaultValues: {
      email: "",
      githubLogin: "",
      role: "FELLOW",
      cohortId: "",
      organizationId: "",
      expiresInDays: EXPIRY_DEFAULT_DAYS,
      ...NO_EXTRAS,
    },
  });

  const watched = form.watch();
  const check = useMemo(
    () =>
      checkInvitationTarget({
        role: watched.role,
        email: normalizeEmailInput(watched.email),
        githubLogin: normalizeGithubInput(watched.githubLogin),
      }),
    [watched.role, watched.email, watched.githubLogin],
  );
  const hasTarget = watched.email !== "" || watched.githubLogin !== "";
  const picked: GrantExtras = { ...NO_EXTRAS, ...Object.fromEntries((["staffRoles", "extraPermissions", "instructorTracks", "taTracks"] as const).map((name) => [name, watched[name] ?? []])) };
  // Said next to the button, because it's about boxes that aren't ticked yet.
  const refusal = grantRefusal(actor, { role: watched.role, ...picked });
  const blocked = check.errors.length > 0 || submitting || refusal !== null;

  async function onSubmit(values: InvitationInput) {
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(values),
      });
      const body = (await response.json().catch(() => null)) as
        | { warnings?: string[]; gitHub?: { login: string; name: string | null } | null; message?: string; account?: AccountFound; fieldErrors?: Record<string, string> }
        | null;
      if (!response.ok) {
        if (body?.account) {
          const { role, cohortId, organizationId } = values;
          setRoleToAdd({ account: body.account, role, cohortId, organizationId, extras: extrasOf(values) });
          return;
        }
        for (const [field, message] of Object.entries(body?.fieldErrors ?? {})) {
          if (field in values) form.setError(field as keyof InvitationInput, { type: "server", message });
        }
        toast.error("The invitation was not created", { description: body?.message ?? "Try again in a moment." });
        return;
      }
      const who = body?.gitHub ? `${body.gitHub.login} on GitHub is ${body.gitHub.name ?? "someone without a name there"}. If that's the wrong person, revoke it below. ` : "";
      toast.success("Invitation created", {
        description:
          who +
          ((body?.warnings ?? []).length > 0
            ? body?.warnings?.join(" ")
            : "Sign-in uses the oldest open invitation that matches the person's email or GitHub login. This one applies on their first sign-in unless an older open invitation already matches them."),
      });
      form.reset({ ...values, email: "", githubLogin: "" });
      router.refresh();
    } catch {
      toast.error("The invitation was not created", { description: "Check your connection and try again." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-6 md:grid-cols-2" noValidate>
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input type="email" autoComplete="off" placeholder="person@example.org" {...field} />
              </FormControl>
              <FormDescription>Used for email sign-in, or to match a verified GitHub email.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="githubLogin"
          render={({ field }) => (
            <FormItem>
              <FormLabel>GitHub login</FormLabel>
              <FormControl>
                <Input autoComplete="off" spellCheck={false} placeholder="octocat" {...field} />
              </FormControl>
              <FormDescription>We look it up when you create the invitation. It stays with that GitHub account, also if the login changes.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <GrantFields cohorts={cohorts} organizations={organizations} gives={gives} />
        <ExtrasInForm actor={actor} />
        {hasTarget && (check.errors.length > 0 || check.warnings.length > 0) ? (
          <div className="md:col-span-2 flex flex-col gap-3">
            {check.errors.length > 0 ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>This invitation cannot be created</AlertTitle>
                <AlertDescription>
                  {check.errors.map((message) => (
                    <p key={message}>{message}</p>
                  ))}
                </AlertDescription>
              </Alert>
            ) : null}
            {check.warnings.length > 0 ? (
              <Alert>
                <AlertTitle>Check before you send</AlertTitle>
                <AlertDescription>
                  {check.warnings.map((message) => (
                    <p key={message}>{message}</p>
                  ))}
                </AlertDescription>
              </Alert>
            ) : null}
          </div>
        ) : null}
        <div className="grid gap-2 md:col-span-2">
          {refusal && <p role="status" className="text-sm">{refusal}</p>}
          <div className="flex flex-wrap items-center gap-1">
            <Button type="submit" className="w-fit" disabled={blocked}>
              {submitting ? "Creating..." : "Create invitation"}
            </Button>
            <HelpIcon about="inviting people" />
          </div>
        </div>
      </form>
      {roleToAdd ? (
        <AddRole
          asked={roleToAdd}
          onClose={(added) => {
            setRoleToAdd(null);
            if (added) form.reset({ ...form.getValues(), email: "", githubLogin: "" });
          }}
        />
      ) : null}
    </Form>
  );
}
