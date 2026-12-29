// Brings in what changed in a semester's homework repo, when an instructor asks for it. The same rules as any import:
// drafts only, all of it or nothing (import.ts).

import { logError } from "../../observability/log";
import type { Db } from "../../auth/store";
import { canPublish, type HomeworkViewer } from "../access";
import { importProblems, type ImportedProblem } from "../import";
import { loadSectionItems, sectionsOf } from "../out";
import { parseProblems } from "../problem-files";
import { findProblems } from "../repo-files";
import { semestersToPlan } from "../schedule";
import { NoAnswer, readHomeworkRepo, RepoProblem, type RepoSettings } from "./github";

/** What came of one problem. "waits" is for a version that doesn't go out by itself, because its homework is out or its time has passed. */
export type Resynced = Pick<ImportedProblem, "versionId" | "week" | "title"> & { change: "new" | "changed" | "solution"; waits: boolean };
export type ResyncResult = { ok: true; commit: string; problems: Resynced[]; /** How many are as they were. */ same: number } | { ok: false; status: 404 | 409 | 502; message: string };

const no = (status: 404 | 409 | 502, message: string): ResyncResult => ({ ok: false, status, message });

export async function resync(db: Db, viewer: HomeworkViewer, semesterId: string, settings: RepoSettings, { now = new Date(), fetcher }: { now?: Date; fetcher?: typeof fetch } = {}): Promise<ResyncResult> {
  const tracks = (viewer.places.length === 0 ? [] : await semestersToPlan(db, viewer, now)).filter((one) => one.semesterId === semesterId && canPublish(viewer, one)).map(({ track }) => track);
  const semester = tracks.length === 0 ? null : await db.semester.findUnique({ where: { id: semesterId }, select: { slug: true, sections: { select: { slug: true, track: true } } } });
  if (!semester) return no(404, "There's no semester here that you publish homework for.");

  let repo;
  try {
    repo = await readHomeworkRepo(settings, semester.slug, { now, fetcher });
  } catch (error) {
    if (!(error instanceof RepoProblem)) throw error;
    const noAnswer = error instanceof NoAnswer;
    if (noAnswer) logError("homework.resync.no_answer", { status: error.status });
    return no(noAnswer ? 502 : 409, error.message);
  }
  const decoder = new TextDecoder();
  const folders = findProblems([...repo.files.keys()], semester.slug).map(({ folder, files }) => ({ folder, files: Object.fromEntries(files.map(({ name, path }) => [name, decoder.decode(repo.files.get(path))])) }));
  if (folders.length === 0) return no(409, "There's no homework in the repo yet.");
  const parsed = parseProblems(folders);
  // Only the names. What's wrong can quote homework of the other track, and the check in the repo says it in full.
  if (!parsed.ok) return no(409, `Nothing changed. The platform can't read ${Object.keys(parsed.errors).join(", ")}. Run the check in the repo again, because the format may have changed since.`);

  // An instructor publishes for their own track, so nothing of the other one comes in with it.
  const sectionTrack = new Map(semester.sections.map(({ slug, track }) => [slug, track]));
  const mine = parsed.problems.filter(({ track, sectionSlug }) => tracks.includes((sectionSlug && sectionTrack.get(sectionSlug)) || track));
  if (mine.length === 0) return no(409, "There's no homework for your track in the repo yet.");
  const result = await importProblems(db, mine, now, { actorId: viewer.userId, commit: repo.sha.slice(0, 7) });
  if (!result.ok) return no(409, `Nothing changed. ${result.errors.join(" ")}`);

  const problems: Resynced[] = [];
  for (const { versionId, week, title, change } of result.problems) {
    if (change === "unchanged") continue;
    const { item } = await db.homeworkVersion.findUniqueOrThrow({ where: { id: versionId }, select: { item: { select: { id: true, semesterId: true, track: true, sectionId: true } } } });
    const inSections = change === "solution" ? [] : (await Promise.all((await sectionsOf(db, item)).map((section) => loadSectionItems(db, { ...section, sectionId: section.id }, now, { id: item.id })))).flat();
    problems.push({ versionId, week, title, change, waits: inSections.some(({ out, plan }) => (out ? !out.versionIds.includes(versionId) : plan.at !== null && plan.at <= now)) });
  }
  return { ok: true, commit: repo.sha.slice(0, 7), problems, same: result.problems.length - problems.length };
}
