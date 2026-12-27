import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { ScheduleTable } from "@/components/homework/schedule-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { withHomeworkReader } from "@/lib/homework/page-access";
import type { ManagedItem } from "@/lib/homework/publishing";
import { loadSchedules, semestersToPlan, type Schedule } from "@/lib/homework/schedule";

export const metadata: Metadata = { title: "Publish homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

const number = (value: number) => value.toLocaleString("en-US");

// Instructors only. Being platform staff is not enough.
export default async function AdminHomeworkPage() {
  const now = new Date();
  const schedules = await withHomeworkReader("/admin/homework", async ({ viewer }, db) => {
    const semesters = await semestersToPlan(db, viewer, now);
    if (semesters.length === 0) notFound();
    return loadSchedules(db, semesters, now);
  });

  return (
    <div>
      <PageHeader
        title="Publish homework"
        description="Homework goes out by itself when that week's class starts, in each section at its own time. Change a time, hold something back, or open one and publish it now."
        actions={
          <Button asChild variant="outline">
            <Link href="/homework/review">Who turned in what</Link>
          </Button>
        }
      />
      <div className="grid gap-12">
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
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Week</TableHead>
                <TableHead scope="col">Item</TableHead>
                <TableHead scope="col">Newest version</TableHead>
                <TableHead scope="col">Turned in</TableHead>
                <TableHead scope="col">Hints given</TableHead>
                <TableHead scope="col">Interviewer</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.itemId}>
                  <TableCell className="tabular-nums">{item.week}</TableCell>
                  <TableCell>
                    <Link href={`/admin/homework/${item.newest.versionId}`} className="font-medium text-link hover:underline hover:underline-offset-4">
                      {item.title}
                    </Link>
                    <span className="block text-sm text-muted-foreground">
                      {item.sheetHeading}
                      {item.section && `, only ${item.section}`}
                      {item.interviewPrep && ", only interview prep"}
                      {item.opensAfter && `. Opens after “${item.opensAfter}” is turned in`}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={item.newest.published || item.newest.outIn.length > 0 ? "outline" : "default"}>{item.newest.published ? "Out" : item.newest.outIn.length > 0 ? `Out in ${item.newest.outIn.join(", ")}` : "Draft"}</Badge>
                    <span className="block text-sm text-muted-foreground">
                      Version {item.newest.number}
                      {item.live !== null && `, fellows see ${item.live}`}
                    </span>
                  </TableCell>
                  <TableCell className="tabular-nums">{item.turnedIn}</TableCell>
                  <TableCell className="tabular-nums">{item.hintsGiven}</TableCell>
                  <TableCell className="tabular-nums">
                    {item.chat ? `${item.chat.messages} ${item.chat.messages === 1 ? "message" : "messages"}` : "No messages"}
                    {item.chat && item.chat.notCovered > 0 && <span className="block text-sm text-muted-foreground">{item.chat.notCovered} not in the facts</span>}
                    {item.chat?.tokens && (
                      <span className="block text-sm text-muted-foreground">
                        Tokens a reply: {number(item.chat.tokens.averageIn)} in, {number(item.chat.tokens.averageOut)} out. Most: {number(item.chat.tokens.mostIn)} in, {number(item.chat.tokens.mostOut)} out.
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
  );
}
