import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { daysInWords, WHEN_LABELS } from "@/lib/cohorts/cohorts";
import type { CohortRow } from "@/lib/cohorts/service";
import { TRACK_LABELS, TRACKS } from "@/lib/permissions";
import { TERM_LABELS } from "@/lib/semesters";

import { CohortDialog } from "./cohort-dialog";

/** Every cohort, the newest first, with how many people are in each track. */
export function CohortsView({ cohorts, manages }: { cohorts: CohortRow[]; /** May add a cohort. */ manages: boolean }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Cohorts"
        description="When each cohort runs, and who is in it. The tracks are the ones of the semester that's running."
        actions={
          <>
            {manages && <CohortDialog cohort={null} />}
            <Button asChild variant="outline">
              <Link href="/admin">Back to admin</Link>
            </Button>
          </>
        }
      />
      {cohorts.length === 0 ? (
        <EmptyState title="No cohorts yet" body="Once there's one, people can be invited into it." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cohort</TableHead>
                <TableHead>When</TableHead>
                {TRACKS.map((track) => (
                  <TableHead key={track} className="text-right">{TRACK_LABELS[track]}</TableHead>
                ))}
                <TableHead className="text-right">No track yet</TableHead>
                <TableHead className="text-right">EPL partners</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cohorts.map((cohort) => (
                <TableRow key={cohort.slug}>
                  <TableCell>
                    <Link href={`/admin/cohorts/${cohort.slug}`} className="font-medium text-link underline-offset-4 hover:underline">{cohort.name}</Link>
                    <p className="text-sm whitespace-nowrap text-muted-foreground">{daysInWords(cohort.startsOn, cohort.endsOn)}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={cohort.when === "now" ? "secondary" : "outline"}>{cohort.when === "now" ? `${WHEN_LABELS.now}, ${TERM_LABELS[cohort.term].toLowerCase()}` : WHEN_LABELS[cohort.when]}</Badge>
                  </TableCell>
                  {TRACKS.map((track) => (
                    <TableCell key={track} className="text-right tabular-nums">{cohort.tracks[track]}</TableCell>
                  ))}
                  <TableCell className="text-right tabular-nums">{cohort.noTrack}</TableCell>
                  <TableCell className="text-right tabular-nums">{cohort.partners}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
