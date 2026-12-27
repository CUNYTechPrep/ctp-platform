import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { withHomeworkReader } from "@/lib/homework/page-access";
import { semestersToPublish, loadManagedItems } from "@/lib/homework/publishing";

export const metadata: Metadata = { title: "Publish homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

const number = (value: number) => value.toLocaleString("en-US");

// Instructors only. Being platform staff is not enough.
export default async function AdminHomeworkPage() {
  const items = await withHomeworkReader("/admin/homework", async ({ viewer }, db) => {
    const semesters = semestersToPublish(viewer);
    if (semesters.length === 0) notFound();
    return loadManagedItems(db, semesters);
  });
  const drafts = items.filter(({ newest }) => !newest.published).length;

  return (
    <div>
      <PageHeader
        title="Publish homework"
        description={drafts === 0 ? "Everything that was imported is out." : `${drafts} ${drafts === 1 ? "draft is" : "drafts are"} waiting. Fellows can't see a draft.`}
        actions={
          <Button asChild variant="outline">
            <Link href="/homework/review">Who turned in what</Link>
          </Button>
        }
      />
      {items.length === 0 ? (
        <EmptyState icon={<NotebookPen aria-hidden="true" />} title="Nothing imported yet" body="Problems show up here as drafts after an import." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Homework items" tabIndex={0}>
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
                    <Badge variant={item.newest.published ? "outline" : "default"}>{item.newest.published ? "Published" : "Draft"}</Badge>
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
      )}
    </div>
  );
}
