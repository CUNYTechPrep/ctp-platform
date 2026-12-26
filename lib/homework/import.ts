// Saves checked problems as draft versions. All of them or none: one transaction.
// Nothing here publishes, so an import never changes what a fellow sees.

import { createHash } from "node:crypto";

import type { Db } from "../auth/store";
import { LONG_WRITE } from "./long-write";
import type { ParsedProblem } from "./problem-files";

export type ImportedProblem = { versionId: string; slug: string; week: number; title: string; version: number; change: "new" | "changed" | "unchanged" };
export type ImportResult = { ok: true; problems: ImportedProblem[] } | { ok: false; errors: string[] };

/** The same problem always gives the same hash, whatever order its files arrived in. */
export function contentHash({ cohortSlug, sectionSlug, opensAfter, interviewPrep, ...problem }: ParsedProblem): string {
  // These two came later and most problems have neither, so those keep the hash they were saved with.
  const parts = opensAfter || interviewPrep ? [{ opensAfter, interviewPrep }] : [];
  return createHash("sha256").update(JSON.stringify([cohortSlug, sectionSlug, problem, ...parts])).digest("hex");
}

function toInterviewRows(interview: ParsedProblem["interview"]) {
  if (!interview) return {};
  const { facts, ...rest } = interview;
  return { ...rest, facts: { create: facts.map((fact, index) => ({ position: index + 1, ...fact })) } };
}

class ImportRefused extends Error {}

const pairSelect = { slug: true, week: true, position: true, sectionId: true, interviewPrep: true } as const;
type InPair = { slug: string; week: number; position: number; sectionId: string | null; interviewPrep: boolean };

/** Why nobody, or not everybody, could ever open the second one. */
function pairProblem(first: InPair, second: InPair): string | null {
  if (second.week < first.week || (second.week === first.week && second.position <= first.position)) return "so it has to come later than that one.";
  if (first.sectionId !== null && first.sectionId !== second.sectionId) return "which only one section gets, so the others could never open it.";
  if (first.interviewPrep && !second.interviewPrep) return "which only interview prep gets, so nobody else could ever open it.";
  return null;
}

export async function importProblems(db: Db, problems: ParsedProblem[]): Promise<ImportResult> {
  const errors: string[] = [];
  const cohorts = new Map((await db.cohort.findMany({ where: { slug: { in: problems.map((p) => p.cohortSlug) } }, include: { sections: true } })).map((cohort) => [cohort.slug, cohort]));
  for (const problem of problems) {
    const cohort = cohorts.get(problem.cohortSlug);
    if (!cohort) errors.push(`There's no cohort called ${problem.cohortSlug}.`);
    else if (problem.sectionSlug && !cohort.sections.some(({ slug }) => slug === problem.sectionSlug)) errors.push(`${problem.slug}: there's no section called ${problem.sectionSlug}.`);
  }
  if (errors.length > 0) return { ok: false, errors: [...new Set(errors)] };

  try {
    const saved = await db.$transaction(async (tx) => {
      // One import at a time for a cohort, so two can't take the same spot. Always in the same order, so they can't block each other.
      for (const id of [...cohorts.values()].map((cohort) => cohort.id).sort()) await tx.$executeRaw`SELECT 1 FROM "cohorts" WHERE "id" = ${id} FOR UPDATE`;
      const out: ImportedProblem[] = [];
      const placed: { id: string; cohortId: string; sectionId: string | null; problem: ParsedProblem }[] = [];
      for (const problem of problems) {
        const cohort = cohorts.get(problem.cohortSlug)!;
        const sectionId = cohort.sections.find(({ slug }) => slug === problem.sectionSlug)?.id ?? null;
        const hash = contentHash(problem);
        const existing = await tx.homeworkItem.findUnique({
          where: { cohortId_slug: { cohortId: cohort.id, slug: problem.slug } },
          include: { opensAfter: { select: { slug: true } }, versions: { orderBy: { number: "desc" }, select: { id: true, number: true, contentHash: true, publishedAt: true } } },
        });
        const published = existing?.versions.some(({ publishedAt }) => publishedAt !== null) ?? false;
        if (existing && published && (existing.week !== problem.week || existing.position !== problem.position || existing.kind !== problem.kind || existing.diagrams !== problem.diagrams || existing.sectionId !== sectionId || existing.interviewPrep !== problem.interviewPrep || (existing.opensAfter?.slug ?? null) !== problem.opensAfter)) {
          throw new ImportRefused(`${problem.slug} is already published in week ${existing.week}, position ${existing.position}. An import can change its text, but not its place, kind, section, what it's drawn with, what it opens after or who gets it.`);
        }
        const latest = existing?.versions[0];
        if (latest?.contentHash === hash) {
          out.push({ versionId: latest.id, slug: problem.slug, week: problem.week, title: problem.title, version: latest.number, change: "unchanged" });
          continue;
        }

        const settings = { diagrams: problem.diagrams, hintsOn: problem.hintsOn, interviewerOn: problem.interview !== null };
        // What fellows see now changes when an instructor publishes, and not before.
        const place = { week: problem.week, position: problem.position, kind: problem.kind, sectionId, sheetHeading: problem.sheetHeading, interviewPrep: problem.interviewPrep, ...(published ? {} : settings) };
        const item = existing
          ? await tx.homeworkItem.update({ where: { id: existing.id }, data: place })
          : await tx.homeworkItem.create({ data: { cohortId: cohort.id, slug: problem.slug, ...place } });
        placed.push({ id: item.id, cohortId: cohort.id, sectionId, problem });

        const number = (latest?.number ?? 0) + 1;
        const version = await tx.homeworkVersion.create({
          data: {
            itemId: item.id,
            number,
            ...settings,
            title: problem.title,
            prompt: problem.prompt,
            appMap: problem.appMap ?? undefined,
            testParams: problem.testParams,
            contentHash: hash,
            starters: problem.starters
              ? {
                  create: [
                    { language: "TYPESCRIPT", ...problem.starters.typescript },
                    { language: "PYTHON", ...problem.starters.python },
                  ],
                }
              : undefined,
            // In an object, because a JSON null is a real answer and a column cannot tell it from "no value".
            testCases: { create: problem.tests.map((test, index) => ({ position: index + 1, name: test.name, note: test.note ?? "", input: test.input, expected: { value: test.expected } })) },
            staffNotes: problem.hintsOn ? { create: { neverSay: problem.neverSay, hints: { create: problem.hints }, ...toInterviewRows(problem.interview) } } : undefined,
          },
        });
        await tx.auditLog.create({ data: { action: "homework.imported", targetType: "homework_item", targetId: item.id, metadata: { version: number } } });
        out.push({ versionId: version.id, slug: problem.slug, week: problem.week, title: problem.title, version: number, change: existing ? "changed" : "new" });
      }
      // Checked at the end, so two problems in one import can trade places.
      for (const { id, cohortId, sectionId, problem } of placed) {
        const { week, position, slug } = problem;
        const clash = await tx.homeworkItem.findFirst({ where: { cohortId, week, position, id: { not: id }, OR: sectionId ? [{ sectionId }, { sectionId: null }] : undefined }, select: { slug: true } });
        if (clash) throw new ImportRefused(`${slug} and ${clash.slug} are both week ${week}, position ${position}.`);
      }
      // Part 1 may come later in the same import, so this waits for all of them.
      for (const { id, cohortId, problem } of placed) {
        const first = problem.opensAfter ? await tx.homeworkItem.findUnique({ where: { cohortId_slug: { cohortId, slug: problem.opensAfter } }, select: { id: true } }) : null;
        if (problem.opensAfter && !first) throw new ImportRefused(`${problem.slug} opens after ${problem.opensAfter}, and there's nothing with that name.`);
        await tx.homeworkItem.update({ where: { id }, data: { opensAfterId: first?.id ?? null } });
      }
      // Every pair in the cohort, because an import can change just one of the two.
      const pairs = await tx.homeworkItem.findMany({ where: { cohortId: { in: [...cohorts.values()].map((cohort) => cohort.id) }, opensAfterId: { not: null } }, select: { ...pairSelect, opensAfter: { select: pairSelect } } });
      for (const { opensAfter: first, ...second } of pairs) {
        const wrong = pairProblem(first!, second);
        if (wrong) throw new ImportRefused(`${second.slug} opens after ${first!.slug}, ${wrong}`);
      }
      return out;
    }, LONG_WRITE);
    return { ok: true, problems: saved };
  } catch (error) {
    if (error instanceof ImportRefused) return { ok: false, errors: [error.message] };
    throw error;
  }
}
