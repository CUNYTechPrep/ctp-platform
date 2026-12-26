// Staff view of every account. Read only: role changes are a later step.

import type { Db } from "../auth/store";

export const PEOPLE_PAGE_SIZE = 50;

export async function listPeople(db: Db, input: { page?: number }) {
  const page = Math.max(1, input.page ?? 1);
  const [total, rows] = await Promise.all([
    db.user.count(),
    db.user.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * PEOPLE_PAGE_SIZE,
      take: PEOPLE_PAGE_SIZE,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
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
      role: row.role,
      status: row.status,
      createdAt: row.createdAt,
      publicId: row.profile?.publicId ?? null,
      cohorts: row.cohortMemberships.map((m) => m.cohort.name),
    })),
  };
}
