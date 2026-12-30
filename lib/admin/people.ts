// Staff's list of every account. Changing roles is in roles.ts, and removing an account in remove-account.ts.

import type { Prisma } from "../../generated/prisma/client";
import { storedTeaching, TEACHING } from "../teaching";
import type { Db } from "../auth/store";
import { canReadSection, MEMBER_ROWS, placeToRead, viewerFrom, type HomeworkViewer } from "../homework/access";
import { privatePageLabel } from "../people/private-page";
import { can, STAFF_ACCESS, storedAccess, type Who } from "../permissions";
import { rolesOf } from "../roles";
import { adminsOnly, useSeenOf } from "./scope";

export const PEOPLE_PAGE_SIZE = 50;

/** Whose name, email or GitHub login has this in it. */
export const called = (q: string): Prisma.UserWhereInput => ({ OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { githubLogin: { contains: q, mode: "insensitive" } }] });
const listed = (where: Prisma.UserWhereInput = {}, closed = false): Prisma.UserWhereInput => ({ AND: [where, { status: closed ? "CLOSED" : { not: "CLOSED" } }] });
/** Everyone on all pages together, for a change of several people at once. */
export const idsOf = async (db: Db, where: Prisma.UserWhereInput, most: number): Promise<string[]> => (await db.user.findMany({ where: listed(where), orderBy: { id: "asc" }, take: most, select: { id: true } })).map(({ id }) => id);

export async function listPeople(db: Db, input: { q?: string; /** From peopleWhere(). */ where?: Prisma.UserWhereInput; page?: number; /** The ones that staff removed, and only those. */ closed?: boolean; /** The staff member who's looking, to say what they find on each fellow's private page. */ viewer?: HomeworkViewer; who?: Who }) {
  const page = Math.max(1, input.page ?? 1);
  const where = listed({ AND: [input.where ?? {}, input.q ? called(input.q) : {}] }, input.closed);
  const [total, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * PEOPLE_PAGE_SIZE,
      take: PEOPLE_PAGE_SIZE,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        extraRoles: true,
        staffAccess: STAFF_ACCESS,
        teachingTracks: TEACHING,
        status: true,
        createdAt: true,
        profile: { select: { publicId: true } },
        sectionMemberships: MEMBER_ROWS,
        authenticator: { select: { confirmedAt: true } },
        _count: { select: { routerKeys: true } },
        cohortMemberships: { orderBy: { createdAt: "asc" }, select: { droppedAt: true, cohort: { select: { name: true } } } },
      },
    }),
  ]);
  const [ids, now] = [rows.map(({ id }) => id), new Date()];
  const [guarded, helpSeen] = await Promise.all([adminsOnly(db, ids, now), input.who && can(input.who, "help.view") ? useSeenOf(db, input.who, ids, now) : new Set<string>()]);
  return {
    total,
    page,
    pageSize: PEOPLE_PAGE_SIZE,
    rows: rows.map((row) => {
      const teaching = storedTeaching(rolesOf(row), row.teachingTracks);
      const place = placeToRead(viewerFrom(row.id, rolesOf(row), row.sectionMemberships, new Date(), teaching));
      return {
      id: row.id,
      name: row.name,
      email: row.email,
      roles: rolesOf(row),
      ...storedAccess(row.staffAccess),
      teaching,
      /** Only an Admin may change or remove this account. */
      adminsOnly: guarded.has(row.id),
      status: row.status,
      /** They sign in by email with a code from an app. */
      authenticator: Boolean(row.authenticator?.confirmedAt),
      createdAt: row.createdAt,
      publicId: row.profile?.publicId ?? null,
      keys: row._count.routerKeys,
      cohorts: row.cohortMemberships.map((m) => (m.droppedAt ? `${m.cohort.name} (dropped)` : m.cohort.name)),
      /** What staff find on the fellow's private page. Null for everyone who has none. */
      privatePage: place && privatePageLabel({ homework: input.viewer !== undefined && canReadSection(input.viewer, place), helpUse: !place.dropped && helpSeen.has(row.id) }),
      };
    }),
  };
}
