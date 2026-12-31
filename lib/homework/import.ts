// Saves checked problems as draft versions. All of them or none: one transaction.
// Nothing here publishes, so an import never changes what a fellow sees now. A draft goes out at its time (out.ts).

import { createHash } from "node:crypto";

import type { Db } from "../auth/store";
import { lockCohort, LONG_WRITE } from "./long-write";
import type { TrackName } from "../permissions";
import { loadOutPerSection } from "./out";
import type { ParsedProblem } from "./problem-files";
import { RUNNER_LANGUAGES } from "../runner/protocol";
import { toDatabase } from "./languages";
import { saveKey } from "./question-keys";
import { saveSolution } from "./solutions";
import { writeAudit } from "../admin/write-audit";

export type ImportedProblem = { versionId: string; slug: string; week: number; title: string; version: number; /** "solution" is a problem that stayed the same, with another solution or other right answers. */ change: "new" | "changed" | "solution" | "unchanged" };
export type ImportResult = { ok: true; problems: ImportedProblem[] } | { ok: false; errors: string[] };

/** The same problem always gives the same hash, whatever order its files arrived in. Its solution and the key of its questions aren't in it: they can be corrected without a new version. */
export function contentHash({ semesterSlug, sectionSlug, opensAfter, startsFrom, tour, interviewPrep, track, solution: _solution, quiz, questionSet, packages, data, starterZip, ...given }: ParsedProblem): string {
  // An Interview Prep Task had another name in its heading. The new name alone isn't a new version.
  const problem = { ...given, sheetHeading: given.kind === "REPO" ? given.sheetHeading.replace(/^(W\d+) Interview Prep Task: /, "$1 Small task: ") : given.sheetHeading };
  // These came later and most problems have none of them, so those keep the hash they were saved with.
  const parts = [...(opensAfter || interviewPrep ? [{ opensAfter, interviewPrep }] : []), ...(track === "WEB_DEV" ? [] : [{ track }]), ...(questionSet ? [{ quiz, questions: questionSet.questions }] : []), ...(packages.length > 0 ? [{ packages }] : []), ...(data.length > 0 ? [{ data }] : []), ...(startsFrom ? [{ startsFrom }] : []), ...(tour ? [{ tour }] : []), ...(starterZip ? [{ starterZip: createHash("sha256").update(starterZip).digest("hex") }] : [])];
  return createHash("sha256").update(JSON.stringify([semesterSlug, sectionSlug, problem, ...parts])).digest("hex");
}

function toInterviewRows(interview: ParsedProblem["interview"]) {
  if (!interview) return {};
  const { facts, ...rest } = interview;
  return { ...rest, facts: { create: facts.map((fact, index) => ({ position: index + 1, ...fact })) } };
}

class ImportRefused extends Error {}

const pairSelect = { slug: true, week: true, position: true, sectionId: true, interviewPrep: true, track: true } as const;
type InPair = { slug: string; week: number; position: number; sectionId: string | null; interviewPrep: boolean; track: TrackName };

/** Why nobody, or not everybody, could ever open the second one. */
function pairProblem(first: InPair, second: InPair): string | null {
  if (first.track !== second.track) return "which is for the other track.";
  if (second.week < first.week || (second.week === first.week && second.position <= first.position)) return "so it has to come later than that one.";
  if (first.sectionId !== null && first.sectionId !== second.sectionId) return "which only one section gets, so the others could never open it.";
  if (first.interviewPrep && !second.interviewPrep) return "which is optional for most fellows, so this one needs interviewPrep too.";
  return null;
}

/** `by` is an instructor who resynced. Without it, a computer sent the files with the import token. */
export async function importProblems(db: Db, problems: ParsedProblem[], now = new Date(), by?: { actorId: string; commit: string }): Promise<ImportResult> {
  const about = { actorId: by?.actorId, from: by ? { commit: by.commit } : {} };
  const errors: string[] = [];
  const semesters = new Map((await db.semester.findMany({ where: { slug: { in: problems.map((p) => p.semesterSlug) } }, include: { sections: true } })).map((semester) => [semester.slug, semester]));
  for (const problem of problems) {
    const semester = semesters.get(problem.semesterSlug);
    if (!semester) errors.push(`There's no semester called ${problem.semesterSlug}.`);
    else if (problem.sectionSlug && !semester.sections.some(({ slug }) => slug === problem.sectionSlug)) errors.push(`${problem.slug}: there's no section called ${problem.sectionSlug}.`);
    else if (problem.starters && !problem.starters.typescript && semester.sections.some(({ slug, track }) => slug === problem.sectionSlug && track === "WEB_DEV")) errors.push(`${problem.slug} is only in Python, and ${problem.sectionSlug} is a web dev section.`);
  }
  if (errors.length > 0) return { ok: false, errors: [...new Set(errors)] };

  try {
    const saved = await db.$transaction(async (tx) => {
      // One import at a time for a semester, so two can't take the same spot. Always in the same order, so they can't block each other.
      for (const id of [...new Set([...semesters.values()].map(({ cohortId }) => cohortId))].sort()) await lockCohort(tx, id);
      const out: ImportedProblem[] = [];
      const placed: { id: string; semesterId: string; sectionId: string | null; track: TrackName; problem: ParsedProblem }[] = [];
      for (const problem of problems) {
        const semester = semesters.get(problem.semesterSlug)!;
        const section = semester.sections.find(({ slug }) => slug === problem.sectionSlug);
        const sectionId = section?.id ?? null;
        // Homework for one section is for that section's track, whatever the file says.
        const track = section?.track ?? problem.track;
        if (problem.kind === "TOUR" && track !== "WEB_DEV") throw new ImportRefused(`${problem.slug} is a tour, and that's only for web dev.`);
        const hash = contentHash(problem);
        const existing = await tx.homeworkItem.findUnique({
          where: { semesterId_slug: { semesterId: semester.id, slug: problem.slug } },
          include: { opensAfter: { select: { slug: true } }, startsFrom: { select: { slug: true } }, versions: { orderBy: { number: "desc" }, select: { id: true, number: true, contentHash: true, publishedAt: true } } },
        });
        // Out in one section is enough: from then on it has to stay the same homework for everyone.
        const published = existing !== null && (existing.versions.some(({ publishedAt }) => publishedAt !== null) || (await loadOutPerSection(tx, existing.id, now)).some(({ out }) => out !== null));
        if (existing && published && (existing.week !== problem.week || existing.position !== problem.position || existing.kind !== problem.kind || existing.tour !== problem.tour || existing.diagrams !== problem.diagrams || existing.sectionId !== sectionId || existing.track !== track || existing.quiz !== problem.quiz || existing.interviewPrep !== problem.interviewPrep || (existing.opensAfter?.slug ?? null) !== problem.opensAfter || (existing.startsFrom?.slug ?? null) !== problem.startsFrom)) {
          throw new ImportRefused(`${problem.slug} is already out in week ${existing.week}, position ${existing.position}. An import can change its text, but not its place, kind, section, track, what it's drawn with, what it opens after or starts from, whether it's a quiz or who gets it.`);
        }
        const latest = existing?.versions[0];
        if (latest?.contentHash === hash) {
          if (existing!.sheetHeading !== problem.sheetHeading) await tx.homeworkItem.update({ where: { id: existing!.id }, data: { sheetHeading: problem.sheetHeading } });
          // The newest version gets the solution as it is now, also when it was imported before there were any.
          const solved = await saveSolution(tx, latest.id, problem.solution);
          const changed = (await saveKey(tx, latest.id, problem.questionSet?.key ?? null)) || solved;
          if (changed) await writeAudit(tx, { actorId: about.actorId, action: "homework.solution_imported", targetType: "homework_item", targetId: existing!.id, metadata: { version: latest.number, ...about.from } });
          out.push({ versionId: latest.id, slug: problem.slug, week: problem.week, title: problem.title, version: latest.number, change: changed ? "solution" : "unchanged" });
          continue;
        }

        const settings = { diagrams: problem.diagrams, hintsOn: problem.hintsOn, interviewerOn: problem.interview !== null };
        // What fellows see now changes when an instructor publishes, and not before.
        const place = { week: problem.week, position: problem.position, kind: problem.kind, tour: problem.tour, sectionId, track, sheetHeading: problem.sheetHeading, interviewPrep: problem.interviewPrep, quiz: problem.quiz, ...(problem.kind === "PITCH" ? {} : { startsFromId: null }), ...(published ? {} : settings) };
        const item = existing
          ? await tx.homeworkItem.update({ where: { id: existing.id }, data: place })
          : await tx.homeworkItem.create({ data: { cohortId: semester.cohortId, semesterId: semester.id, slug: problem.slug, ...place } });
        // Only project pitches have dates of their own, and what they turn into would be due then.
        if (existing?.kind === "PITCH" && problem.kind !== "PITCH") await tx.projectDates.deleteMany({ where: { itemId: item.id } });
        placed.push({ id: item.id, semesterId: semester.id, sectionId, track, problem });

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
            packages: problem.packages,
            dataFiles: { create: problem.data.map((file) => ({ ...file, bytes: new TextEncoder().encode(file.content).length })) },
            starterRepo: problem.starterZip ? { create: { bytes: problem.starterZip.length, content: new Uint8Array(problem.starterZip) } } : undefined,
            questions: problem.questionSet?.questions,
            contentHash: hash,
            starters: problem.starters
              ? {
                  create: RUNNER_LANGUAGES.flatMap((language) => {
                    const starter = problem.starters![language];
                    return starter ? [{ language: toDatabase(language), ...starter }] : [];
                  }),
                }
              : undefined,
            // In an object, because a JSON null is a real answer and a column cannot tell it from "no value".
            testCases: { create: problem.tests.map((test, index) => ({ position: index + 1, name: test.name, note: test.note ?? "", input: test.input, expected: { value: test.expected } })) },
            staffNotes: problem.hintsOn ? { create: { neverSay: problem.neverSay, hints: { create: problem.hints }, ...toInterviewRows(problem.interview) } } : undefined,
          },
        });
        await saveSolution(tx, version.id, problem.solution);
        await saveKey(tx, version.id, problem.questionSet?.key ?? null);
        await writeAudit(tx, { actorId: about.actorId, action: "homework.imported", targetType: "homework_item", targetId: item.id, metadata: { version: number, ...about.from } });
        out.push({ versionId: version.id, slug: problem.slug, week: problem.week, title: problem.title, version: number, change: existing ? "changed" : "new" });
      }
      // Checked at the end, so two problems in one import can trade places.
      for (const { id, semesterId, sectionId, track, problem } of placed) {
        const { week, position, slug } = problem;
        const clash = await tx.homeworkItem.findFirst({ where: { semesterId, track, week, position, id: { not: id }, OR: sectionId ? [{ sectionId }, { sectionId: null }] : undefined }, select: { slug: true } });
        if (clash) throw new ImportRefused(`${slug} and ${clash.slug} are both week ${week}, position ${position}.`);
      }
      // Part 1 may come later in the same import, so this waits for all of them.
      for (const { id, semesterId, problem } of placed) {
        const first = problem.opensAfter ? await tx.homeworkItem.findUnique({ where: { semesterId_slug: { semesterId, slug: problem.opensAfter } }, select: { id: true } }) : null;
        if (problem.opensAfter && !first) throw new ImportRefused(`${problem.slug} opens after ${problem.opensAfter}, and there's nothing with that name.`);
        await tx.homeworkItem.update({ where: { id }, data: { opensAfterId: first?.id ?? null } });
      }
      for (const { id, semesterId, track, problem } of placed) {
        if (problem.kind !== "PITCH") continue;
        const from = problem.startsFrom ? await tx.homeworkItem.findUnique({ where: { semesterId_slug: { semesterId, slug: problem.startsFrom } }, select: { id: true, kind: true, track: true } }) : null;
        if (problem.startsFrom && (from?.kind !== "WRITING" || from.track !== track)) throw new ImportRefused(`${problem.slug} starts from ${problem.startsFrom}, and there's no WRITING item with that name in its track.`);
        await tx.homeworkItem.update({ where: { id }, data: { startsFromId: from?.id ?? null } });
        // A section has one voting list, so there's one thing to vote for.
        const other = await tx.homeworkItem.findFirst({ where: { semesterId, track, kind: "PITCH", id: { not: id } }, select: { slug: true } });
        if (other) throw new ImportRefused(`${problem.slug} and ${other.slug} are both PITCH items. A track has one in a semester.`);
      }
      // Every pair in the semester, because an import can change just one of the two.
      const pairs = await tx.homeworkItem.findMany({ where: { semesterId: { in: [...semesters.values()].map(({ id }) => id) }, opensAfterId: { not: null } }, select: { ...pairSelect, opensAfter: { select: pairSelect } } });
      for (const { opensAfter: first, ...second } of pairs) {
        const wrong = pairProblem(first!, second);
        if (wrong) throw new ImportRefused(`${second.slug} opens after ${first!.slug}, ${wrong}`);
      }
      // The same for what a pitch starts from.
      const starts = await tx.homeworkItem.findMany({ where: { semesterId: { in: [...semesters.values()].map(({ id }) => id) }, startsFromId: { not: null } }, select: { slug: true, track: true, startsFrom: { select: { slug: true, kind: true, track: true } } } });
      for (const { slug, track, startsFrom } of starts) {
        if (startsFrom!.kind !== "WRITING" || startsFrom!.track !== track) throw new ImportRefused(`${slug} starts from ${startsFrom!.slug}, which has to stay WRITING in the same track.`);
      }
      return out;
    }, LONG_WRITE);
    return { ok: true, problems: saved };
  } catch (error) {
    if (error instanceof ImportRefused) return { ok: false, errors: [error.message] };
    throw error;
  }
}
