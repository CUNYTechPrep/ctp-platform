// A section's voting list and its two dates. An instructor of the track changes them, and its own TA reads them, with
// the pitches. A TA never gets who picked what (docs/homework.md).

import { loadManager, lockManager, managesTeams } from "../admin/managers";
import { writeAudit } from "../admin/write-audit";
import type { Db, Tx } from "../auth/store";
import { isPartner } from "../cohorts/partners";
import { canPublish, canReviewSection, placeOf, reviewSections, type HomeworkViewer, type ReviewSection } from "../homework/access";
import { nextUpdate } from "../homework/drafts";
import { fromNewYorkClock, toNewYorkClock } from "../homework/weeks";
import { NO_NAME } from "../profiles/name";
import { allPitches, loadDates, lockSection, OWN_PITCH, pitchesHere, pitchItemOf, toOwnPitch } from "./on-the-list";
import type { ListChange } from "./list-change";
import { isOpen, isTheirProject, MAX_CHOICES, PREP, type LineStarts, type ListLine, type ProjectsPage } from "./rules";
import type { When } from "./service";
import { sizesOf, usualSizes } from "./sizes";

/** What a line has for its team. Its partners are the ones who have the role now. */
const STARTS = { minPeople: true, maxPeople: true, repoUrl: true, repoLabels: true, partners: { where: { place: { user: isPartner() } }, select: { userId: true } } } as const;

/** Null for someone who doesn't look after this section. */
export async function loadProjects(db: Db, viewer: HomeworkViewer, section: ReviewSection, now: Date): Promise<ProjectsPage | null> {
  if (!canReviewSection(viewer, section)) return null;
  const place = placeOf(section);
  const mayChange = canPublish(viewer, section);
  const manager = mayChange ? await loadManager(db, viewer.userId, now) : null;
  const seesVotes = manager !== null && managesTeams(manager, section);
  const item = await pitchItemOf(db, place, now);
  const { dates, set } = item ? await loadDates(db, section.id, item) : { dates: { pitches: null, votes: null }, set: false };
  const pitches = item ? (await allPitches(db, place, item.id)).sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id)) : [];
  const lines = await db.projectChoice.findMany({ where: { sectionId: section.id }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { id: true, title: true, about: true, hiddenAt: true, updatedAt: true, ...STARTS } });
  const built = mayChange ? await db.team.findMany({ where: { pitchId: { in: pitches.map(({ id }) => id) }, members: { some: { leftAt: null } } }, orderBy: { name: "asc" }, select: { name: true, pitchId: true } }) : [];
  const onTeams = mayChange ? await db.teamMember.findMany({ where: { userId: { in: pitches.map(({ userId }) => userId) }, leftAt: null, team: { semesterId: section.semesterId, track: section.track } }, select: { userId: true } }) : [];
  const partners = mayChange ? await db.partnerCohort.findMany({ where: { cohortId: section.cohortId, user: isPartner() }, orderBy: { user: { name: "asc" } }, select: { user: { select: { id: true, name: true } } } }) : [];
  const { prepAbout } = await db.section.findUniqueOrThrow({ where: { id: section.id }, select: { prepAbout: true } });
  const credits = seesVotes && item ? new Map((await db.projectPitch.findMany({ where: { id: { in: pitches.map(({ id }) => id) } }, select: { id: true, credit: true } })).map(({ id, credit }) => [id, credit])) : null;
  const pickedBy = seesVotes && item ? await whoPicked(db, section, item.id, pitches.map(({ id }) => id)) : null;
  const others = mayChange && lines.length === 0 ? (await reviewSections(db, viewer)).filter((other) => other.id !== section.id && canPublish(viewer, other)) : [];
  const counts = others.length > 0 ? await db.projectChoice.groupBy({ by: ["sectionId"], where: { sectionId: { in: others.map(({ id }) => id) }, hiddenAt: null }, _count: true }) : [];
  return {
    section: { id: section.id, name: section.name, slug: section.slug },
    mayChange,
    picksHref: seesVotes ? `/teaching/projects/picks/${section.id}` : null,
    item: item && { title: item.title, week: item.week, slug: item.slug, out: item.out !== null },
    dates: {
      pitches: dates.pitches?.toISOString() ?? null,
      votes: dates.votes?.toISOString() ?? null,
      open: { pitches: isOpen(dates.pitches, now), votes: isOpen(dates.votes, now) },
      set,
      clocks: { pitches: dates.pitches ? toNewYorkClock(dates.pitches) : "", votes: dates.votes ? toNewYorkClock(dates.votes) : "" },
    },
    lines: lines.map(({ id, title, about, hiddenAt, updatedAt, ...has }): ListLine => ({ id, title, about, hidden: hiddenAt !== null, updatedAt: updatedAt.toISOString(), pickedBy: seesVotes ? (pickedBy?.get(id) ?? []) : null, ...(mayChange && { starts: startsOf(id, has) }) })),
    ...(mayChange && { partners: partners.map(({ user }) => ({ id: user.id, name: user.name.trim() || NO_NAME })) }),
    prep: { about: prepAbout ?? PREP.about, saved: prepAbout, pickedBy: seesVotes ? (pickedBy?.get(PREP.key) ?? []) : null },
    pitches: pitches.map(({ userId: writer, updatedAt: _at, ...pitch }) => ({ ...pitch, ...(mayChange && { writerOnTeam: onTeams.some(({ userId }) => userId === writer), teams: built.filter(({ pitchId }) => pitchId === pitch.id).map(({ name }) => name) }), ...(credits && { credit: credits.get(pitch.id) ?? null }), pickedBy: seesVotes ? (pickedBy?.get(pitch.id) ?? []) : null })),
    copyFrom: others.flatMap(({ id, name }) => counts.filter(({ sectionId }) => sectionId === id).map(({ _count }) => ({ id, name, count: _count }))),
  };
}

type Has = { minPeople: number | null; maxPeople: number | null; repoUrl: string | null; repoLabels: string[]; partners: { userId: string }[] };
const startsOf = (id: string, { minPeople, maxPeople, repoUrl, repoLabels, partners }: Has): LineStarts => ({ sizes: sizesOf(`choice:${id}`, null, { min: minPeople, max: maxPeople }), repoUrl: repoUrl ?? "", repoLabels, partners: partners.map(({ userId }) => userId) });

/** Everyone whose vote has a line or a pitch of this section, by name. Also who left since, because their vote is why a line can't be deleted. */
async function whoPicked(db: Db, { id, cohortId }: ReviewSection, itemId: string, pitchIds: string[]): Promise<Map<string, NonNullable<ListLine["pickedBy"]>>> {
  const votes = await db.projectVote.findMany({
    // Interview prep is on every list, so there it's only whoever is a fellow of this section.
    where: { itemId, OR: [{ ranks: { some: { choice: { sectionId: id } } } }, { ranks: { some: { pitchId: { in: pitchIds } } } }, { AND: [{ ranks: { some: { prep: true } } }, { user: pitchesHere({ sectionId: id, cohortId }) }] }] },
    select: { userId: true, ranks: { select: { place: true, pitchId: true, choiceId: true, prep: true } }, user: { select: { name: true } } },
  });
  const voters = votes.map(({ userId }) => userId);
  const here = new Set((await db.user.findMany({ where: { id: { in: voters }, ...pitchesHere({ sectionId: id, cohortId }) }, select: { id: true } })).map((user) => user.id));
  // Whoever has a project already has no ranking that counts.
  const settled = new Set((await db.projectPitch.findMany({ where: { itemId, live: true, userId: { in: voters } }, select: { userId: true, ...OWN_PITCH } })).filter((pitch) => isTheirProject(toOwnPitch(pitch))).map(({ userId }) => userId));
  const by = new Map<string, NonNullable<ListLine["pickedBy"]>>();
  for (const { userId, ranks, user } of votes) {
    if (settled.has(userId)) continue;
    const person = { name: user.name.trim() || NO_NAME, away: !here.has(userId) };
    for (const { place, pitchId, choiceId, prep } of ranks) {
      const key = prep ? PREP.key : (choiceId ?? pitchId);
      // Someone who moved since has interview prep on their new section's list, not on this one.
      if (key && (key !== PREP.key || here.has(userId))) by.set(key, [...(by.get(key) ?? []), { ...person, rank: place }]);
    }
  }
  for (const all of by.values()) all.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  return by;
}

export type ListResult = { ok: true; page: ProjectsPage } | { ok: false; status: 404 | 409 | 422; message: string; page?: ProjectsPage };
type Refused = { status: 404 | 409 | 422; message: string };
const GONE: Refused = { status: 409, message: "That choice isn't on the list anymore. The page shows the newest list now." };

export async function changeList(db: Db, viewer: HomeworkViewer, sectionId: string, change: ListChange, when: When): Promise<ListResult> {
  const clock = () => (typeof when === "function" ? when() : when);
  let now = clock();
  const section = (await reviewSections(db, viewer)).find(({ id }) => id === sectionId);
  const NOT_THEIRS: Refused = { status: 404, message: "There's no such section, or its list isn't yours to change." };
  if (!section || !canPublish(viewer, section)) return { ok: false, ...NOT_THEIRS };
  const refused = await db.$transaction(async (tx) => {
    // They can have stopped teaching it since the request came in. Whoever changes that waits for this lock.
    const manager = await lockManager(tx, viewer.userId, ("partners" in change && change.partners) || [], now);
    if (!manager?.teaches.some(({ semesterId, track }) => semesterId === section.semesterId && track === section.track)) return NOT_THEIRS;
    await lockSection(tx, sectionId);
    // Once it's their turn, so a page that someone loads while this one waits isn't newer than the change.
    now = clock();
    return apply(tx, viewer, section, change, now);
  });
  if (refused === NOT_THEIRS) return { ok: false, ...refused };
  const page = (await loadProjects(db, viewer, section, now)) ?? undefined;
  if (refused) return { ok: false, ...refused, page };
  return page ? { ok: true, page } : { ok: false, status: 404, message: "This section isn't yours anymore." };
}

/** What a change says about its team, as the line has it. The usual size is saved as none. */
function toStarts({ sizes, repoUrl, repoLabels }: Extract<ListChange, { do: "add" | "edit" }>) {
  const usual = usualSizes("choice:", null);
  const own = sizes && (sizes.min !== usual.min || sizes.max !== usual.max);
  return { ...(sizes && { minPeople: own ? sizes.min : null, maxPeople: own ? sizes.max : null }), ...(repoUrl !== undefined && { repoUrl: repoUrl || null }), ...(repoLabels && { repoLabels }) };
}
const NOT_A_PARTNER: Refused = { status: 409, message: "Only an EPL partner of this cohort can be on a choice. The page shows the newest list now." };

async function apply(tx: Tx, viewer: HomeworkViewer, section: ReviewSection, change: ListChange, now: Date): Promise<Refused | null> {
  const sectionId = section.id;
  // What a line says isn't in the audit log, only that it changed.
  const note = (what: string, more: object = {}) => writeAudit(tx, { actorId: viewer.userId, action: "project.list_changed", targetType: "section", targetId: sectionId, metadata: { sectionId, what, ...more } });

  if (change.do === "dates") {
    const [pitchesDueAt, votesDueAt] = [fromNewYorkClock(change.pitches), fromNewYorkClock(change.votes)];
    if (!pitchesDueAt || !votesDueAt) return { status: 422, message: "Pick a day and a time for both." };
    if (pitchesDueAt > votesDueAt) return { status: 422, message: "Rankings can't close before pitches do." };
    const item = await pitchItemOf(tx, placeOf(section), now);
    const NONE: Refused = { status: 409, message: "This track has no project homework yet." };
    if (!item) return NONE;
    // An import can make it into other homework, and that has no dates of its own. The two wait for each other.
    await tx.$executeRaw`SELECT 1 FROM "homework_items" WHERE "id" = ${item.id} FOR NO KEY UPDATE`;
    if ((await tx.homeworkItem.count({ where: { id: item.id, kind: "PITCH" } })) === 0) return NONE;
    const where = { itemId_sectionId: { itemId: item.id, sectionId } };
    const before = await tx.projectDates.findUnique({ where, select: { pitchesDueAt: true, votesDueAt: true } });
    if (before?.pitchesDueAt.getTime() === pitchesDueAt.getTime() && before.votesDueAt.getTime() === votesDueAt.getTime()) return null;
    await tx.projectDates.upsert({ where, update: { pitchesDueAt, votesDueAt }, create: { itemId: item.id, sectionId, pitchesDueAt, votesDueAt }, select: { itemId: true } });
    await writeAudit(tx, { actorId: viewer.userId, action: "project.dates_set", targetType: "section", targetId: sectionId, metadata: { sectionId, itemId: item.id, pitches: pitchesDueAt.toISOString(), votes: votesDueAt.toISOString() } });
    return null;
  }

  if (change.do === "prep") {
    const { prepAbout } = await tx.section.findUniqueOrThrow({ where: { id: sectionId }, select: { prepAbout: true } });
    // Without words of their own it goes back to the usual ones.
    const about = change.about === "" || change.about === PREP.about ? null : change.about;
    if (prepAbout === about) return null;
    if (prepAbout !== change.expected) return { status: 409, message: "Someone else changed this choice meanwhile. Look at it again before you save." };
    await tx.section.update({ where: { id: sectionId }, data: { prepAbout: about }, select: { id: true } });
    await note("edited");
    return null;
  }

  if (change.do === "pitch") {
    const item = await pitchItemOf(tx, placeOf(section), now);
    const pitch = item && (await tx.projectPitch.findFirst({ where: { id: change.id, itemId: item.id, live: true, user: pitchesHere({ sectionId, cohortId: section.cohortId }) }, select: { id: true, offAt: true, updatedAt: true } }));
    if (!pitch) return { status: 409, message: "That pitch isn't in this section anymore. The page shows the newest list now." };
    if ((pitch.offAt !== null) === change.off) return null;
    // Its writer changed nothing, so the date stays, and a form that's open can still be saved. A draft of teams goes by offChangedAt.
    await tx.projectPitch.update({ where: { id: pitch.id }, data: { offAt: change.off ? now : null, offChangedAt: now, updatedAt: pitch.updatedAt }, select: { id: true } });
    await note(change.off ? "pitch_hidden" : "pitch_shown");
    return null;
  }

  const lines = await tx.projectChoice.findMany({ where: { sectionId }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { id: true, title: true, about: true, position: true, hiddenAt: true, updatedAt: true, ...STARTS } });
  const taken = (title: string, but?: string) => title.toLowerCase() === PREP.title.toLowerCase() || lines.some((line) => line.id !== but && line.title.toLowerCase() === title.toLowerCase());
  const TAKEN: Refused = { status: 409, message: "The list has a choice with that title already." };
  const last = lines.at(-1)?.position ?? 0;
  if ((change.do === "add" || change.do === "edit") && change.partners && (await tx.partnerCohort.count({ where: { cohortId: section.cohortId, userId: { in: change.partners }, user: isPartner() } })) !== new Set(change.partners).size) return NOT_A_PARTNER;
  const link = (choiceId: string, ids: readonly string[]) => tx.projectChoicePartner.createMany({ data: [...new Set(ids)].map((userId) => ({ choiceId, userId, cohortId: section.cohortId })), skipDuplicates: true });

  if (change.do === "add") {
    if (lines.length >= MAX_CHOICES) return { status: 409, message: `A list has at most ${MAX_CHOICES} choices.` };
    if (taken(change.title)) return TAKEN;
    const { id } = await tx.projectChoice.create({ data: { sectionId, title: change.title, about: change.about, position: last + 1, ...toStarts(change) }, select: { id: true } });
    await link(id, change.partners ?? []);
    await note("added");
    return null;
  }
  if (change.do === "copy") {
    const from = change.from === sectionId ? undefined : await tx.section.findFirst({ where: { id: change.from, semesterId: section.semesterId, track: section.track }, select: { id: true, semesterId: true, track: true } });
    if (!from || !canPublish(viewer, from)) return { status: 404, message: "That section's list isn't yours to copy." };
    if (lines.length > 0) return { status: 409, message: "This list isn't empty anymore. The page shows it now." };
    const theirs = await tx.projectChoice.findMany({ where: { sectionId: from.id, hiddenAt: null }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { title: true, about: true, minPeople: true, maxPeople: true, repoUrl: true, partners: STARTS.partners } });
    if (theirs.length === 0) return { status: 409, message: "That section's list is empty now." };
    // Not the labels: two teams in one repo each need their own.
    for (const [index, { partners, ...line }] of theirs.entries()) {
      const { id } = await tx.projectChoice.create({ data: { ...line, sectionId, position: index + 1 }, select: { id: true } });
      await link(id, partners.map(({ userId }) => userId));
    }
    await note("copied", { count: theirs.length });
    return null;
  }

  const index = lines.findIndex(({ id }) => id === change.id);
  const line = lines[index];
  if (!line) return GONE;
  const where = { id: line.id };
  if (change.do === "edit") {
    const set = toStarts(change);
    const partners = change.partners && [...new Set(change.partners)].sort();
    const samePartners = !partners || partners.join() === line.partners.map(({ userId }) => userId).sort().join();
    const sameStarts = (Object.keys(set) as (keyof typeof set)[]).every((key) => JSON.stringify(set[key]) === JSON.stringify(line[key]));
    if (line.title === change.title && line.about === change.about && sameStarts && samePartners) return null;
    if (line.updatedAt.toISOString() !== change.expected) return { status: 409, message: "Someone else changed this choice meanwhile. Look at it again before you save." };
    const sizes = sizesOf(`choice:${line.id}`, null, { min: line.minPeople, max: line.maxPeople });
    if (change.sizes && change.sizesFrom && (sizes.min !== change.sizesFrom.min || sizes.max !== change.sizesFrom.max)) return { status: 409, message: `Someone else changed the sizes to ${sizes.min} and ${sizes.max} meanwhile. Copy what you want to keep, cancel, and edit it again.` };
    if (taken(change.title, line.id)) return TAKEN;
    await tx.projectChoice.update({ where, data: { title: change.title, about: change.about, ...set, updatedAt: nextUpdate(line.updatedAt, now) }, select: { id: true } });
    if (partners && !samePartners) {
      await tx.projectChoicePartner.deleteMany({ where: { choiceId: line.id, userId: { notIn: partners } } });
      await link(line.id, partners);
    }
    await note("edited");
  } else if (change.do === "hide") {
    if ((line.hiddenAt !== null) === change.hidden) return null;
    await tx.projectChoice.update({ where, data: { hiddenAt: change.hidden ? now : null }, select: { id: true } });
    await note(change.hidden ? "hidden" : "shown");
  } else if (change.do === "move") {
    if (change.by === "top") {
      // One before the first. Nobody reads the number, only the order.
      if (index > 0) await tx.projectChoice.update({ where, data: { position: lines[0]!.position - 1, updatedAt: line.updatedAt }, select: { id: true } });
      return null;
    }
    const other = lines[index + change.by];
    if (!other) return null;
    // Moving one isn't worth a line in the audit log. `updatedAt` stays too, so an open form can still be saved.
    await tx.projectChoice.update({ where, data: { position: other.position, updatedAt: line.updatedAt }, select: { id: true } });
    await tx.projectChoice.update({ where: { id: other.id }, data: { position: line.position, updatedAt: other.updatedAt }, select: { id: true } });
  } else {
    const votes = await tx.projectVote.count({ where: { OR: [{ ranks: { some: { choiceId: line.id } } }, { firstChoiceId: line.id }, { secondChoiceId: line.id }] } });
    if (votes > 0) return { status: 409, message: "Someone ranked this, so it can't be deleted. Hide it instead." };
    await tx.projectChoice.delete({ where, select: { id: true } });
    await note("deleted");
  }
  return null;
}
