import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadges } from "@/components/ctp/role-badge";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { HomeworkTokenRows } from "@/components/homework/token-table";
import { VoiceNote, VoiceTable } from "@/components/homework/voice-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ClosedAccount } from "@/lib/admin/closed-account";
import { total } from "@/lib/ai/tokens";
import { formatClassTime } from "@/lib/homework/weeks";
import { NO_NAME } from "@/lib/profiles/name";

const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section aria-labelledby={id} className="grid min-w-0 gap-3">
    <h2 id={id} className="font-heading text-xl font-semibold">
      {title}
    </h2>
    {children}
  </section>
);

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "long" });
const KEY_KIND = { CODE: "Claude Code", MODELS: "Other models" } as const;

/** What's kept of a removed account. Staff only. */
export function ClosedAccountView({ account: { name, email, githubLogin, roles, closed, places, keys, work, tokens, voice } }: { account: ClosedAccount }) {
  const used = tokens.reduce((sum, item) => sum + total(item.used), 0);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={name.trim() || NO_NAME}
        description={closed ? `This account was removed on ${DAY.format(closed.at)}${closed.by ? ` by ${closed.by}` : ""}. Only staff see this page.` : "This account was removed. Only staff see this page."}
        actions={
          <Button asChild variant="outline">
            <Link href="/admin/people?show=closed">Back to closed accounts</Link>
          </Button>
        }
      />
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { term: "Email", value: email },
          { term: "GitHub login", value: githubLogin ?? "None" },
          { term: "Roles", value: <RoleBadges roles={roles} /> },
          { term: "Was in", value: places.join(", ") || "No cohort or section" },
        ].map(({ term, value }) => (
          <div key={term} className="min-w-0">
            <dt className="text-sm text-muted-foreground">{term}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <Section id="kept-work" title="Homework">
        {work.length === 0 ? (
          <p className="text-muted-foreground">They didn&apos;t start any homework.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Their homework" tabIndex={0}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Homework</TableHead>
                  <TableHead>Where it stands</TableHead>
                  <TableHead>Turned in</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {work.map(({ itemId, title, week, cohort, submissionId, submittedAt, progress }) => (
                  <TableRow key={itemId}>
                    <TableHead scope="row" className="h-auto min-w-48 py-2 whitespace-normal text-foreground">
                      {submissionId ? (
                        <Link href={`/homework/review/${submissionId}`} className="text-link underline-offset-4 hover:underline">
                          {title}
                        </Link>
                      ) : (
                        title
                      )}
                      <span className="block text-sm font-normal text-muted-foreground">
                        {cohort}, Week {week}
                      </span>
                    </TableHead>
                    <TableCell>{progress === "not-excused" ? <Badge variant="outline">Not excused</Badge> : <ProgressBadge progress={progress} />}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{progress === "started" || !submittedAt ? "No" : formatClassTime(submittedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>
      <Section id="kept-tokens" title="Claude's help">
        <p className="text-muted-foreground">{used === 0 ? "They used none on homework." : `${Math.round(used).toLocaleString("en-US")} tokens on homework. It counts tokens, never what they wrote.`}</p>
        {used > 0 && <HomeworkTokenRows items={tokens} />}
        {voice.length > 0 && (
          <>
            <VoiceTable label="Voice for each piece of homework" first="Homework" people={false} rows={voice.map(({ itemId, title, week, used }) => ({ key: itemId, name: title, more: `Week ${week}`, used }))} />
            <VoiceNote missing={voice.some(({ used }) => used.missing)} />
          </>
        )}
      </Section>
      <Section id="kept-keys" title="Router keys">
        {keys.length === 0 ? (
          <p className="text-muted-foreground">They had none.</p>
        ) : (
          <>
            <p className="text-muted-foreground">
              Turned off before the account was closed. What they used is on the{" "}
              <Link href="/admin/tokens/keys" className="text-link underline underline-offset-4">
                Keys page
              </Link>
              .
            </p>
            <ul className="list-disc pl-5">
              {keys.map(({ routerId, kind }) => (
                <li key={routerId}>
                  <code>{routerId}</code>, {KEY_KIND[kind]}
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </div>
  );
}
