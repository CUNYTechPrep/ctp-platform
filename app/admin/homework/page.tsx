import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/ctp/empty-state";
import { ListTable, ListTableBody, ListTableCell, ListTableHead, ListTableHeader, ListTableRow, ListTableRowHead, opensRow } from "@/components/ctp/list-table";
import { PageHeader } from "@/components/ctp/page-header";
import { ResyncButton } from "@/components/homework/resync-button";
import { ScheduleTable } from "@/components/homework/schedule-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { withHomeworkReader } from "@/lib/homework/page-access";
import { readRepoSettings } from "@/lib/homework/repo/github";
import type { ManagedItem } from "@/lib/homework/publishing";
import { loadSchedules, semestersToPlan, type Schedule } from "@/lib/homework/schedule";

export const metadata: Metadata = { title: "Publish homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

const number = (value: number) => value.toLocaleString("en-US");

// Instructors only. Being platform staff is not enough.
export default async function AdminHomeworkPage() {
  const now = new Date();
  const canResync = (await readRepoSettings()) !== null;
  const { schedules, repos } = await withHomeworkReader("/admin/homework", async ({ viewer }, db) => {
    const semesters = await semestersToPlan(db, viewer, now);
    if (semesters.length === 0) notFound();
    // One repo for each semester, also for someone who teaches both tracks.
    return { schedules: await loadSchedules(db, semesters, now), repos: semesters.filter(({ semesterId }, index) => semesters.findIndex((other) => other.semesterId === semesterId) === index) };
  });

  return (
    <div>
      <PageHeader
        back={{ href: "/me", text: "Your dashboard" }}
        title="Publish homework"
        description="Homework goes out by itself when that week's class starts, in each section at its own time. Change a time, hold something back, or open one and publish it now."
        actions={
          <Button asChild variant="outline">
            <Link href="/homework/review">Who turned in what</Link>
          </Button>
        }
      />
      <div className="grid gap-12">
        {canResync && (
          <div className="grid gap-3">
            {repos.map(({ semesterId, title }) => <ResyncButton key={semesterId} semesterId={semesterId} semester={repos.length === 1 ? null : title.split(",")[0]!} />)}
          </div>
        )}
        {schedules.map((schedule) => <ScheduleSection key={`${schedule.semesterId} ${schedule.track}`} schedule={schedule} now={now} alone={schedules.length === 1} />)}
      </div>
    </div>
  );
}

function ScheduleSection({ schedule, now, alone }: { schedule: Schedule; now: Date; alone: boolean }) {
  const { items, title } = schedule;
  const id = `${schedule.semesterId}-${schedule.track}`;
  if (items.length === 0) {
    return (
      <section aria-labelledby={id} className="grid gap-3">
        <h2 id={id} className={alone ? "sr-only" : "font-heading text-xl font-semibold"}>{title}</h2>
        <EmptyState icon={<NotebookPen aria-hidden="true" />} title="Nothing imported yet" body="Problems show up here after an import, with the time they go out." />
      </section>
    );
  }
  return (
    <section aria-labelledby={id} className="grid gap-8">
      <div className="grid gap-3">
        <h2 id={id} className="font-heading text-xl font-semibold">{alone ? "When it goes out" : title}</h2>
        <ScheduleTable schedule={schedule} now={now} />
      </div>
      <div className="grid gap-3">
        <h3 className="font-heading text-lg font-semibold">Versions, and how it went</h3>
        <ItemsTable items={items} title={title} />
      </div>
    </section>
  );
}

function ItemsTable({ items, title }: { items: ManagedItem[]; title: string }) {
  return (
        <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label={`Homework items, ${title}`} tabIndex={0}>
          <ListTable>
            <ListTableHeader>
              <ListTableRow>
                <ListTableHead>Week</ListTableHead>
                <ListTableHead>Item</ListTableHead>
                <ListTableHead>Newest version</ListTableHead>
                <ListTableHead>Turned in</ListTableHead>
                <ListTableHead>Hints given</ListTableHead>
                <ListTableHead>Interviewer</ListTableHead>
              </ListTableRow>
            </ListTableHeader>
            <ListTableBody>
              {items.map((item) => (
                <ListTableRow key={item.itemId}>
                  <ListTableCell place="line" label="Week" className="tabular-nums">{item.week}</ListTableCell>
                  <ListTableRowHead place="block">
                    <Link href={`/admin/homework/${item.newest.versionId}`} className={`text-link hover:underline hover:underline-offset-4 ${opensRow}`}>
                      {item.title}
                    </Link>
                    <span className="block text-sm font-normal text-muted-foreground">
                      {item.sheetHeading}
                      {item.section && `, only ${item.section}`}
                      {item.interviewPrep && ", only required on a team without a project"}
                      {item.opensAfter && `. Opens after “${item.opensAfter}” is turned in`}
                    </span>
                  </ListTableRowHead>
                  <ListTableCell place="block">
                    <Badge variant={item.newest.published || item.newest.outIn.length > 0 ? "outline" : "default"}>{item.newest.published ? "Out" : item.newest.outIn.length > 0 ? `Out in ${item.newest.outIn.join(", ")}` : "Draft"}</Badge>
                    <span className="block text-sm text-muted-foreground max-sm:ml-2 max-sm:inline">
                      Version {item.newest.number}
                      {item.live !== null && `, fellows see ${item.live}`}
                    </span>
                  </ListTableCell>
                  <ListTableCell place="line" label="Turned in" className="tabular-nums">{item.turnedIn}</ListTableCell>
                  <ListTableCell place="more" label="Hints given" className="tabular-nums">{item.hintsGiven}</ListTableCell>
                  <ListTableCell place="more" label="Interviewer" className="tabular-nums">
                    {item.chat ? `${item.chat.messages} ${item.chat.messages === 1 ? "message" : "messages"}` : "No messages"}
                    {item.chat && item.chat.notCovered > 0 && <span className="block text-sm text-muted-foreground">{item.chat.notCovered} not in the facts</span>}
                    {item.chat?.tokens && (
                      <span className="block text-sm text-muted-foreground">
                        Tokens a reply: {number(item.chat.tokens.averageIn)} in, {number(item.chat.tokens.averageOut)} out. Most: {number(item.chat.tokens.mostIn)} in, {number(item.chat.tokens.mostOut)} out.
                      </span>
                    )}
                  </ListTableCell>
                </ListTableRow>
              ))}
            </ListTableBody>
          </ListTable>
        </div>
  );
}
