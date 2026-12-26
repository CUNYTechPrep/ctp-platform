import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadge } from "@/components/ctp/role-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listPeople, PEOPLE_PAGE_SIZE } from "@/lib/admin/people";
import { requireRole, withViewer } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "People | Admin | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

function pageParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number.parseInt(raw ?? "1", 10);
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 10_000 ? parsed : 1;
}

export default async function AdminPeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole("/admin/people", "STAFF");
  const page = pageParam((await searchParams).page);
  const result = await withViewer((_session, db) => listPeople(db, { page }));
  const pageCount = Math.max(1, Math.ceil(result.total / PEOPLE_PAGE_SIZE));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="People"
        description={`${result.total} ${result.total === 1 ? "account" : "accounts"}, newest first.`}
        actions={
          <Button asChild variant="outline">
            <Link href="/admin">Back to admin</Link>
          </Button>
        }
      />
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Cohorts</TableHead>
              <TableHead>Profile</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.rows.map((person) => (
              <TableRow key={person.id}>
                <TableCell className="font-medium">{person.name || "No name"}</TableCell>
                <TableCell className="max-w-56 truncate">{person.email}</TableCell>
                <TableCell>
                  <RoleBadge role={person.role} />
                </TableCell>
                <TableCell>
                  <Badge variant={person.status === "ACTIVE" ? "outline" : "destructive"}>
                    {person.status === "ACTIVE" ? "Active" : "Suspended"}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">{person.cohorts.join(", ") || "None"}</TableCell>
                <TableCell>
                  {person.profileSlug ? (
                    <Link href={`/people/${person.profileSlug}`} className="text-primary underline-offset-4 hover:underline">
                      View profile
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">None yet</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between">
          {result.page > 1 ? (
            <Button asChild variant="outline">
              <Link href={`/admin/people?page=${result.page - 1}`} rel="prev">Previous</Link>
            </Button>
          ) : <span />}
          <span className="text-sm text-muted-foreground">Page {result.page} of {pageCount}</span>
          {result.page < pageCount ? (
            <Button asChild variant="outline">
              <Link href={`/admin/people?page=${result.page + 1}`} rel="next">Next</Link>
            </Button>
          ) : <span />}
        </nav>
      ) : null}
    </div>
  );
}
