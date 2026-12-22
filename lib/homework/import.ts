// Saves checked problems as draft versions. All of them or none: one transaction.
// Nothing here publishes, so an import never changes what a fellow sees.

import { createHash } from "node:crypto";

import type { Db } from "../auth/store";
import type { ParsedProblem } from "./problem-files";

export type ImportedProblem = { slug: string; week: number; title: string; version: number; change: "new" | "changed" | "unchanged" };
export type ImportResult = { ok: true; problems: ImportedProblem[] } | { ok: false; errors: string[] };

/** The same problem always gives the same hash, whatever order its files arrived in. */
export function contentHash({ cohortSlug, sectionSlug, ...problem }: ParsedProblem): string {
  return createHash("sha256").update(JSON.stringify([cohortSlug, sectionSlug, problem])).digest("hex");
}

class ImportRefused extends Error {}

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
      const out: ImportedProblem[] = [];
      for (const problem of problems) {
        const cohort = cohorts.get(problem.cohortSlug)!;
        const sectionId = cohort.sections.find(({ slug }) => slug === problem.sectionSlug)?.id ?? null;
        const hash = contentHash(problem);
        const existing = await tx.homeworkItem.findUnique({
          where: { cohortId_slug: { cohortId: cohort.id, slug: problem.slug } },
          include: { versions: { orderBy: { number: "desc" }, select: { number: true, contentHash: true, publishedAt: true } } },
        });
        const published = existing?.versions.some(({ publishedAt }) => publishedAt !== null) ?? false;
        if (existing && published && (existing.week !== problem.week || existing.position !== problem.position || existing.kind !== problem.kind || existing.sectionId !== sectionId)) {
          throw new ImportRefused(`${problem.slug} is already published in week ${existing.week}, position ${existing.position}. An import can change its text, but not its place, kind or section.`);
        }
        const latest = existing?.versions[0];
        if (latest?.contentHash === hash) {
          out.push({ slug: problem.slug, week: problem.week, title: problem.title, version: latest.number, change: "unchanged" });
          continue;
        }

        const place = { week: problem.week, position: problem.position, kind: problem.kind, sectionId, sheetHeading: problem.sheetHeading, diagramsOn: problem.diagramsOn, hintsOn: problem.hintsOn };
        const item = existing
          ? await tx.homeworkItem.update({ where: { id: existing.id }, data: place })
          : await tx.homeworkItem.create({ data: { cohortId: cohort.id, slug: problem.slug, ...place } });
        const clash = await tx.homeworkItem.findFirst({
          where: { cohortId: cohort.id, week: problem.week, position: problem.position, id: { not: item.id }, OR: sectionId ? [{ sectionId }, { sectionId: null }] : undefined },
          select: { slug: true },
        });
        if (clash) throw new ImportRefused(`${problem.slug} and ${clash.slug} are both week ${problem.week}, position ${problem.position}.`);

        const number = (latest?.number ?? 0) + 1;
        await tx.homeworkVersion.create({
          data: {
            itemId: item.id,
            number,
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
            staffNotes: problem.hintsOn ? { create: { neverSay: problem.neverSay, hints: { create: problem.hints } } } : undefined,
          },
        });
        await tx.auditLog.create({ data: { action: "homework.imported", targetType: "homework_item", targetId: item.id, metadata: { version: number } } });
        out.push({ slug: problem.slug, week: problem.week, title: problem.title, version: number, change: existing ? "changed" : "new" });
      }
      return out;
    });
    return { ok: true, problems: saved };
  } catch (error) {
    if (error instanceof ImportRefused) return { ok: false, errors: [error.message] };
    throw error;
  }
}
