"use client";

import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { CSV_MAX_BYTES, readCsvEmails, type CsvEmails } from "@/lib/invitations/csv";
import { EXPIRY_DEFAULT_DAYS, IMPORT_MAX, importSchema, type ImportInput } from "@/lib/invitations/schema";
import { ROLE_LABELS, type AccountRole, type Role } from "@/lib/roles";

import { GrantFields, type Option } from "./grant-fields";

type ImportAnswer = { invited: string[]; hasAccount: string[]; alreadyInvited: { email: string; role: Role }[] };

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
            <p>{invalid.length === 1 ? "This line has" : "These lines have"} no address we can use, and won&apos;t be invited:</p>
            <Lines lines={invalid.map(({ line, value }) => `Line ${line}: ${value.slice(0, 80) || "empty"}`)} />
          </>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

function Imported({ answer, role }: { answer: ImportAnswer; role: AccountRole }) {
  const { invited, hasAccount, alreadyInvited } = answer;
  return (
    <Alert role="status" className="md:col-span-2">
      <AlertTitle>
        {people(invited.length)} invited as {ROLE_LABELS[role]}
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        {invited.length > 0 ? <p>No email has gone out. Choose who gets one under “Email invitations” below.</p> : null}
        {hasAccount.length > 0 ? (
          <>
            <p>Already have an account, so nothing changed for them:</p>
            <Lines lines={hasAccount} />
          </>
        ) : null}
        {alreadyInvited.length > 0 ? (
          <>
            <p>Already invited. Their earlier invitation stays as it is:</p>
            <Lines lines={alreadyInvited.map((person) => `${person.email} (${ROLE_LABELS[person.role]})`)} />
          </>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

// Invites everyone in a CSV file. The file is read here in the browser, so staff
// see who is in it first. The server checks the addresses again.
export function ImportForm({ cohorts, organizations }: { cohorts: Option[]; organizations: Option[] }) {
  const router = useRouter();
  const [found, setFound] = useState<CsvEmails | null>(null);
  const [imported, setImported] = useState<{ answer: ImportAnswer; role: AccountRole } | null>(null);
  // A new key empties the file box, which can't be done through its value.
  const [fileKey, setFileKey] = useState(0);
  const form = useForm<ImportInput>({
    resolver: zodResolver(importSchema),
    // No role to begin with: a wrong one would have to be undone person by person.
    defaultValues: { emails: [], cohortId: "", organizationId: "", expiresInDays: EXPIRY_DEFAULT_DAYS },
  });
  const { isSubmitting } = form.formState;
  const role = form.watch("role") as AccountRole | undefined;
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

  async function onSubmit(values: ImportInput) {
    try {
      const response = await fetch("/api/admin/invitations/import", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(values),
      });
      const body = (await response.json().catch(() => null)) as (ImportAnswer & { message?: string }) | null;
      if (!response.ok || !body) {
        toast.error("Nobody was invited", { description: body?.message ?? "Try again in a moment." });
        return;
      }
      setImported({ answer: body, role: values.role });
      setFound(null);
      setFileKey((key) => key + 1);
      form.setValue("emails", []);
      router.refresh();
    } catch {
      toast.error("We could not tell if they were invited", { description: "Check your connection, then look at the list below before you try again." });
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-6 md:grid-cols-2" noValidate>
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
        {imported ? <Imported {...imported} /> : null}
        <GrantFields cohorts={cohorts} organizations={organizations} />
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
            {isSubmitting ? "Inviting..." : count > 0 ? `Invite ${people(count)}${role ? ` as ${ROLE_LABELS[role]}` : ""}` : "Invite people"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
