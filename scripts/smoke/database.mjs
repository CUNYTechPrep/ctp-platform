// The one smoke test that changes something does a homework problem. It takes a
// made-up fellow who hasn't started on it, and takes their work out again at the
// end, so it never touches work that a developer did by hand. Its connection
// comes from page-gate/database.mjs, which only opens a database on this computer.

const WORK = `from submissions s join homework_items i on i.id = s."itemId" where i.slug = $1 and s."userId" =`;

/** A seeded fellow in a section, without work on this problem. */
export async function findDoer(client, slug) {
  const { rows } = await client.query(
    `select u.id, u.name, u.email from section_members m join users u on u.id = m."userId" join sections c on c.id = m."sectionId"
     where m.role = 'FELLOW' and c.slug = 'friday' and u.status = 'ACTIVE' and u.email like '%@example.com' and not exists (select 1 ${WORK} u.id)
     order by u.email limit 1`,
    [slug],
  );
  if (!rows[0]) throw new Error(`Every made-up fellow has work on ${slug} already. Run pnpm local --fresh, or pnpm db:seed on an empty database.`);
  return rows[0];
}

export async function findWork(client, slug, userId) {
  const { rows } = await client.query(`select s.id ${WORK} $2`, [slug, userId]);
  return rows[0]?.id ?? "nothing-was-saved";
}

export const removeWork = (client, slug, userId) => client.query(`delete from submissions where id in (select s.id ${WORK} $2)`, [slug, userId]);
