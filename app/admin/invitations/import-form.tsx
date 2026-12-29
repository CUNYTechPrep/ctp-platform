"use client";

import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { CANNOT_COMBINE, STAFF_NOTE } from "@/lib/admin/role-change";
import { allowedMethods } from "@/lib/auth/policy";
import { CSV_MAX_BYTES, readCsvEmails, type CsvEmails } from "@/lib/invitations/csv";
import { accountsIn, type ImportRow } from "@/lib/invitations/import-rows";
import { EXPIRY_DEFAULT_DAYS, IMPORT_MAX, importSchema, type ImportInput } from "@/lib/invitations/schema";
import { ROLES, ROLE_LABELS, rolesInWords, type Role } from "@/lib/roles";

import { GrantFields, type Option } from "./grant-fields";

const SHOWN_LINES = 10;
const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);

/** A short list, with the count of the rest. */
function Lines({ lines }: { lines: string[] }) {
  return (
    <ul className="list-disc pl-5">
      {lines.slice(0, SHOWN_LINES).map((line) => (
        <li key={line} className="break-words">
          {line}
        </li>
      ))}
      {lines.length > SHOWN_LINES ? <li>and {lines.length - SHOWN_LINES} more</li> : null}
    </ul>
  );
}

function Found({ found }: { found: CsvEmails }) {
  const { column, emails, repeated, invalid } = found;
  return (
    <Alert role="status" className="md:col-span-2">
      <AlertTitle>
        {people(emails.length)} found{column ? ` in the column “${column}”` : ""}
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        {emails.length > 0 ? <Lines lines={emails} /> : null}
        {repeated > 0 ? <p>{repeated === 1 ? "1 repeat is" : `${repeated} repeats are`} left out.</p> : null}
        {invalid.length > 0 ? (
          <>
            <p>{invalid.length === 1 ? "This line has" : "These lines have"} no address we can use, and will be left out:</p>
            <Lines lines={invalid.map(({ line, value }) => `Line ${line}: ${value.slice(0, 80) || "empty"}`)} />
          </>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

type Answer = { rows: ImportRow[]; seen: string };
type Asked = Answer & { values: ImportInput };

/** The rows of an upload by what happens to them. `done` is for after it was saved. */
function Outcome({ rows, role, done }: { rows: ImportRow[]; role: Role; done: boolean }) {
  const label = ROLE_LABELS[role];
  const say = (row: ImportRow) => ("name" in row && row.name.trim() ? `${row.name} (${row.email})` : row.email);
  const nothing = (why: string) => rows.filter((row) => row.will === "nothing" && row.why === why);
  const withRoles = (row: ImportRow) => (row.will === "invite" ? say(row) : `${say(row)}: ${rolesInWords(row.roles)}`);
  const signsOut = rows.filter((row) => row.will === "add" && row.note).length;
  const groups: { title: string; lines: string[] }[] = [
    { title: done ? `Invited as ${label}` : `Get an invitation as ${label}`, lines: rows.filter(({ will }) => will === "invite").map(say) },
    { title: done ? `${label} was added to their account` : `Have an account, and get ${label} added to it right away`, lines: rows.flatMap((row) => (row.will === "add" ? [`${say(row)}: ${rolesInWords(row.roles)}${done ? " before" : " now"}${row.suspended ? ", stays suspended" : ""}`] : [])) },
    { title: done ? "Added to the cohort or organization" : `Are ${label} already, and get added to the cohort or organization`, lines: rows.filter(({ will }) => will === "place").map(say) },
    { title: `Are ${label} already, so nothing changes`, lines: nothing("has-role").map(say) },
    { title: "Have an open invitation, which stays as it is", lines: nothing("invited").map(withRoles) },
    { title: "Had their account removed, so nothing changes", lines: nothing("closed").map(say) },
    { title: "Can only be changed by an Admin, so nothing changes", lines: nothing("admins-only").map(withRoles) },
    { title: `Can't be ${label} as well, so nothing changes`, lines: nothing("cannot-combine").map(withRoles) },
  ];
  return (
    <div className="flex flex-col gap-4 text-sm">
      {groups.map(({ title, lines }) =>
        lines.length > 0 ? (
          <section key={title} className="flex flex-col gap-1">
            <h3 className="font-semibold">
              {title} ({lines.length})
            </h3>
            <Lines lines={lines} />
          </section>
        ) : null,
      )}
      {nothing("cannot-combine").length > 0 ? <p>{CANNOT_COMBINE}</p> : null}
      {signsOut > 0 && !done ? <p>{people(signsOut)} will be signed out, because {label} accounts can only sign in {allowedMethods(role).includes("github") ? "with GitHub, using a verified email that matches" : "with an email link"}.</p> : null}
    </div>
  );
}

/** "Invite 2 people and update 1 account" */
function inWords(rows: ImportRow[]): string {
  const invites = rows.filter(({ will }) => will === "invite").length;
  const accounts = accountsIn(rows).length;
  const words = [invites > 0 ? `invite ${people(invites)}` : "", accounts > 0 ? `update ${accounts === 1 ? "1 account" : `${accounts} accounts`}` : ""].filter(Boolean).join(" and ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Takes in everyone in a CSV file. The file is read here in the browser. Then the server
// says what would happen to each person, and nothing is saved before staff confirm that.
export function ImportForm({ cohorts, organizations, gives = ROLES }: { cohorts: Option[]; organizations: Option[]; /** The roles they can pick from. */ gives?: readonly Role[] }) {
  const router = useRouter();
  const [found, setFound] = useState<CsvEmails | null>(null);
  const [imported, setImported] = useState<Asked | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [saving, setSaving] = useState(false);
  // A new key empties the file box, which can't be done through its value.
  const [fileKey, setFileKey] = useState(0);
  const form = useForm<ImportInput>({
    resolver: zodResolver(importSchema),
    // No role to begin with: a wrong one would have to be undone person by person.
    defaultValues: { emails: [], cohortId: "", organizationId: "", expiresInDays: EXPIRY_DEFAULT_DAYS, seen: null },
  });
  const { isSubmitting } = form.formState;
  const role = form.watch("role") as Role | undefined;
  const count = found?.emails.length ?? 0;

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    setFound(null);
    setImported(null);
    form.setValue("emails", []);
    form.clearErrors("emails");
    if (!file) return;
    const result = file.size > CSV_MAX_BYTES ? { error: "This file is over 1 MB. Save only the email column and try again." } : readCsvEmails(await file.text());
    // They chose another file while this one was being read.
    if (input.files?.[0] !== file) return;
    if ("error" in result) {
      form.setError("emails", { type: "file", message: result.error });
      return;
    }
    setFound(result);
    form.setValue("emails", result.emails);
  }

  /** With `seen: null` this only asks what would happen. Null when it didn't work, which it has said by then. */
  async function send(values: ImportInput): Promise<Answer | null> {
    try {
      const response = await fetch("/api/admin/invitations/import", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(values),
      });
      const body = (await response.json().catch(() => null)) as (Partial<Answer> & { message?: string }) | null;
      if (response.ok && body?.rows && body.seen) {
        // The page shows what came of it, so an error from before would be wrong.
        toast.clear();
        return { rows: body.rows, seen: body.seen };
      }
      toast.error(values.seen ? "Nothing was changed" : "We couldn't check this file", { description: body?.message ?? "Try again in a moment." });
      // Something changed since the preview, so it has to be made again.
      if (response.status === 409) setAsked(null);
    } catch {
      toast.error(values.seen ? "We could not tell if that was saved" : "We couldn't check this file", {
        description: values.seen ? "Check your connection, then look at the list below before you try again." : "Check your connection and try again.",
      });
    }
    return null;
  }

  async function check(values: ImportInput) {
    const answer = await send({ ...values, seen: null });
    if (answer) setAsked({ ...answer, values });
  }

  async function confirm({ seen, values }: Asked) {
    setSaving(true);
    const saved = await send({ ...values, seen });
    setSaving(false);
    if (!saved) return;
    setAsked(null);
    setImported({ ...saved, values });
    setFound(null);
    setFileKey((key) => key + 1);
    form.setValue("emails", []);
    router.refresh();
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(check)} className="grid gap-6 md:grid-cols-2" noValidate>
        <FormField
          control={form.control}
          name="emails"
          render={({ field }) => (
            <FormItem className="md:col-span-2">
              <FormLabel>CSV file</FormLabel>
              <FormControl>
                {/* Not while an upload runs: its answer empties this box, and would take a newer file with it. */}
                <Input key={fileKey} type="file" accept=".csv,text/csv" disabled={isSubmitting} name={field.name} ref={field.ref} onBlur={field.onBlur} onChange={(event) => void readFile(event)} />
              </FormControl>
              <FormDescription>
                Up to {IMPORT_MAX} people. Put the heading “Email” above the addresses. Other columns are ignored.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        {found ? <Found found={found} /> : null}
        {imported ? (
          <Alert role="status" className="md:col-span-2">
            <AlertTitle>Done</AlertTitle>
            <AlertDescription className="flex flex-col gap-2">
              <Outcome rows={imported.rows} role={imported.values.role} done />
              {imported.rows.some(({ will }) => will === "invite") ? <p>No email has gone out. Choose who gets one under “Email invitations” below.</p> : null}
            </AlertDescription>
          </Alert>
        ) : null}
        <GrantFields cohorts={cohorts} organizations={organizations} gives={gives} />
        {role === "FELLOW" || role === "STAFF" ? (
          <Alert className="md:col-span-2">
            <AlertTitle>{ROLE_LABELS[role]} accounts sign in with GitHub</AlertTitle>
            <AlertDescription>
              Each address must be a verified email on the person&apos;s GitHub account. If you know their GitHub login instead, invite them one at a time.
            </AlertDescription>
          </Alert>
        ) : null}
        <div className="md:col-span-2">
          <Button type="submit" disabled={isSubmitting || count === 0}>
            {isSubmitting ? "Checking..." : count > 0 ? `Check ${people(count)}` : "Check people"}
          </Button>
          <p className="mt-2 text-sm text-muted-foreground">You see what happens to each of them first.</p>
        </div>
      </form>
      {asked ? (
        <Dialog open onOpenChange={() => !saving && setAsked(null)}>
          <DialogContent className="max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{inWords(asked.rows) ? `${inWords(asked.rows)}?` : "Nothing to do"}</DialogTitle>
              <DialogDescription>Nobody loses a role, and no email goes out.</DialogDescription>
            </DialogHeader>
            {asked.values.role === "STAFF" && inWords(asked.rows) ? (
              <p className="text-sm">
                <strong>This makes people staff.</strong> {STAFF_NOTE}
              </p>
            ) : null}
            <Outcome rows={asked.rows} role={asked.values.role} done={false} />
            <DialogFooter className="gap-2">
              <Button type="button" variant="ghost" disabled={saving} onClick={() => setAsked(null)}>
                {inWords(asked.rows) ? "Cancel" : "Close"}
              </Button>
              {inWords(asked.rows) ? (
                <Button type="button" disabled={saving} onClick={() => void confirm(asked)}>
                  {saving ? "Saving..." : inWords(asked.rows)}
                </Button>
              ) : null}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </Form>
  );
}
