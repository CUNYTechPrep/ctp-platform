// Staff's list of every account. Changing roles is in roles.ts.

import type { Db } from "../auth/store";
import { rolesOf } from "../roles";

export const PEOPLE_PAGE_SIZE = 50;

export async function listPeople(db: Db, input: { q?: string; page?: number }) {
  const page = Math.max(1, input.page ?? 1);
  const { q } = input;
  const like = { contains: q, mode: "insensitive" as const };
  const where = q ? { OR: [{ name: like }, { email: like }, { githubLogin: like }] } : {};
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
        status: true,
        createdAt: true,
        profile: { select: { publicId: true } },
        cohortMemberships: { orderBy: { createdAt: "asc" }, select: { cohort: { select: { name: true } } } },
      },
    }),
  ]);
  return {
    total,
    page,
    pageSize: PEOPLE_PAGE_SIZE,
    rows: rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      roles: rolesOf(row),
      status: row.status,
      createdAt: row.createdAt,
      publicId: row.profile?.publicId ?? null,
      cohorts: row.cohortMemberships.map((m) => m.cohort.name),
    })),
  };
}
