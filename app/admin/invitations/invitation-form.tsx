"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { checkInvitationTarget } from "@/lib/invitations/policy";
import {
  EXPIRY_DEFAULT_DAYS,
  EXPIRY_MAX_DAYS,
  invitationSchema,
  normalizeEmailInput,
  normalizeGithubInput,
  type InvitationInput,
} from "@/lib/invitations/schema";
import { ROLE_LABELS, ROLES } from "@/lib/roles";

const NONE = "none";

type Option = { id: string; name: string };

// Create-invitation form. Live hints come from checkInvitationTarget (the same
// rule the server applies): a blocking problem disables submit, a warning does
// not. The server validates again with invitationSchema.
export function InvitationForm({ cohorts, organizations }: { cohorts: Option[]; organizations: Option[] }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const form = useForm<InvitationInput>({
    resolver: zodResolver(invitationSchema),
    mode: "onTouched",
    defaultValues: {
      email: "",
      githubLogin: "",
      role: "FELLOW",
      cohortId: "",
      organizationId: "",
      expiresInDays: EXPIRY_DEFAULT_DAYS,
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
  const blocked = check.errors.length > 0 || submitting;

  async function onSubmit(values: InvitationInput) {
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          ...values,
          cohortId: values.cohortId === NONE ? "" : values.cohortId,
          organizationId: values.organizationId === NONE ? "" : values.organizationId,
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | { warnings?: string[]; message?: string; fieldErrors?: Record<string, string> }
        | null;
      if (!response.ok) {
        for (const [field, message] of Object.entries(body?.fieldErrors ?? {})) {
          if (field in values) form.setError(field as keyof InvitationInput, { type: "server", message });
        }
        toast.error("The invitation was not created", { description: body?.message ?? "Try again in a moment." });
        return;
      }
      toast.success("Invitation created", {
        description:
          (body?.warnings ?? []).length > 0
            ? body?.warnings?.join(" ")
            : "Sign-in uses the oldest open invitation that matches the person's email or GitHub login. This one applies on their first sign-in unless an older open invitation already matches them.",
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
              <FormDescription>Matches a GitHub sign-in with this login.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="role"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Role</FormLabel>
              <Select onValueChange={field.onChange} value={field.value}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose a role" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="expiresInDays"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Expires after (days)</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={EXPIRY_MAX_DAYS}
                  name={field.name}
                  ref={field.ref}
                  onBlur={field.onBlur}
                  value={Number.isNaN(field.value) ? "" : field.value}
                  onChange={(event) => field.onChange(event.target.valueAsNumber)}
                />
              </FormControl>
              <FormDescription>Default {EXPIRY_DEFAULT_DAYS} days, up to {EXPIRY_MAX_DAYS}.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="cohortId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Cohort (optional)</FormLabel>
              <Select onValueChange={(value) => field.onChange(value === NONE ? "" : value)} value={field.value || NONE}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="No cohort" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value={NONE}>No cohort</SelectItem>
                  {cohorts.map((cohort) => (
                    <SelectItem key={cohort.id} value={cohort.id}>
                      {cohort.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="organizationId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Organization (optional)</FormLabel>
              <Select onValueChange={(value) => field.onChange(value === NONE ? "" : value)} value={field.value || NONE}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="No organization" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value={NONE}>No organization</SelectItem>
                  {organizations.map((org) => (
                    <SelectItem key={org.id} value={org.id}>
                      {org.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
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
        <div className="md:col-span-2">
          <Button type="submit" disabled={blocked}>
            {submitting ? "Creating..." : "Create invitation"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
