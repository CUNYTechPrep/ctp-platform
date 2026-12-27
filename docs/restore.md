# Getting the database back

**tl;dr**

- Look first. Old data opens beside the live database, and nothing changes.
- Put back only what's missing when you can. Everyone's newer work stays.
- Replace the whole database only when most of it is wrong. Everyone's work since then goes with it.
- We can only go back as far as the [history window](#before-real-people-are-in-it), so start soon.
- **The steps in Neon and Cloudflare are untested** until the [practice run](#practice) is done. The commands that copy data back worked on a
  local Postgres with made-up people.
- On production this is Ryan's. Fellows don't have a login for it ([data-teams.md](data-teams.md)).

| What happened | Do this |
| --- | --- |
| A migration failed halfway | Usually no restore. Follow [Prisma's steps](https://www.prisma.io/docs/guides/migrate/production-troubleshooting) |
| A migration worked, but the code breaks | No restore. Write [a new migration](migrations.md) |
| Rows were deleted | [Put back rows](#put-back-rows) |
| A column was dropped or overwritten | [Put back a column](#put-back-a-column) |
| Most of the data is wrong | [Replace the whole database](#replace-the-whole-database) |
| The Neon project was deleted | [Recover the project](#recover-the-project) |

## First

1. **Write down the time** it went wrong, with the time zone. The audit log (`/admin/audit`) has it for something staff did. For a
   migration, run this in Neon's SQL Editor. Its times are in UTC:

   ```sql
   SELECT migration_name, started_at FROM _prisma_migrations ORDER BY started_at DESC LIMIT 5;
   ```

2. **Don't deploy.** Hold **Deploy to production**, and for staging hold merges to `main`. A deploy runs the waiting migrations.
3. **Pause the site** if it's still doing damage, or if you'll replace the whole database. In Cloudflare: **Workers & Pages →
   `ctp-platform` → Settings → Domains & Routes → `workers.dev` → Disable**. Do the same for any other address there. The platform is
   offline for everyone until you turn it on again, and a deploy can turn it on too.

## Look at the old data

- In Neon: pick the branch, then **Postgres database → SQL Editor**, and press the clock (**Time Travel**).
- Pick a minute before it went wrong and run a `SELECT`. It can only read.
- Compare it with now. How many rows are missing? Which tables? That decides what you do next.

## Put back rows

1. In Neon: **Branches → New branch**. The parent is the damaged branch. Pick **Branch data and schema from a past point in time**, a minute
   before it went wrong, and leave **Auto-delete** at one day.
2. That branch has real people in it. Its address goes to nobody, and not in a `.env` file.
3. Copy the direct address of both branches ([which one that is](data-model.md#running-against-neon)). Paste each one when the terminal waits. You won't see it:

   ```bash
   read -rs PAST    # the new branch, from before
   read -rs LIVE    # the damaged one
   ```

4. Name the tables that lost rows, and the ones those rows belong to ([the list](data-model.md)):

   ```bash
   set -o pipefail
   pg_dump "$PAST" --data-only --inserts --on-conflict-do-nothing \
     -t public.submissions -t public.code_drafts |
     psql "$LIVE" -q -v ON_ERROR_STOP=1 -1
   ```

5. Count the rows again, open the page, and delete the branch.

- It adds what's missing and leaves every row that's still there alone. You can run it twice.
- It also brings back what someone deleted on purpose since then. So name only the tables you need.
- `pg_dump` has to be at least as new as the database's Postgres.

## Put back a column

1. If it's gone, add it again in a new migration and deploy that. Also add any `analytics` view that went with it.
2. Make the branch and the two addresses as in [Put back rows](#put-back-rows), steps 1 to 3.
3. Copy the values by id. Here it's `headline` in `profiles`:

   ```bash
   psql "$PAST" -c 'COPY (SELECT id, headline FROM profiles) TO STDOUT' |
     psql "$LIVE" -v ON_ERROR_STOP=1 -1 \
       -c 'CREATE TEMP TABLE old_values (id text PRIMARY KEY, value text)' \
       -c '\copy old_values FROM pstdin' \
       -c 'UPDATE profiles p SET headline = o.value FROM old_values o WHERE p.id = o.id AND p.headline IS NULL'
   ```

`IS NULL` keeps what people typed since. For a column that was overwritten, use the wrong value there.

## Replace the whole database

1. [Pause the site](#first).
2. In Neon: pick the branch, then **Backup & Restore**. Pick the time, look at **Preview data**, and press **Restore**.
   - The address stays the same, so no secret changes.
   - Neon keeps the database as it was, in a branch with `_old_` in its name. To ask it something, add a compute on that branch's page.
   - Don't restore production **from another branch**. It would stop being a root branch, and its daily snapshots may stop.
3. Before anyone gets back in:
   - **Sign everyone out:** `DELETE FROM sessions;`. Sign-ins that staff had ended would work again.
   - **Do again what staff did since.** An account that was removed is open again, and a fellow who was dropped is back. Ask the `_old_` branch,
     with your time in UTC:

     ```sql
     SELECT "createdAt", action, "targetType", "targetId" FROM audit_logs
     WHERE "createdAt" > '2027-03-02 18:40' ORDER BY 1;
     ```

   - **Check the data teams' logins.** One that you dropped since then is back.
   - **Bring back newer work** that wasn't damaged, with [Put back rows](#put-back-rows). `PAST` is the `_old_` branch this time. It adds new rows, and
     doesn't update a row that was there before.
4. **Was it a migration?** The list of migrations went back too, so the next deploy runs the bad one again.
   - Fix that migration in a PR first. It's the one time an old one may change. The **Migration rules** check will be red, and Ryan decides.
   - Staging ran it too. Take staging back to before it the same way, or start it empty. Then merge.
   - Everyone starts their own database again with `pnpm local --fresh`.
5. Turn the address on again in Cloudflare, sign in, and open a few pages.
6. Keep the `_old_` branch for a week, then delete it. It has real people in it, and it costs storage. If it's
   protected, take that off first. Launch only has room for two protected branches.

## Recover the project

- **Within 7 days:** in Neon, on the **Projects** page, press **Manage** in the banner, then **Recover**. The branches, snapshots and addresses come back.
  [What doesn't](https://neon.com/docs/manage/projects) is on Neon's page.
- **After 7 days it's gone.**

## Older than the history window

- Use a daily snapshot: **Backup & Restore**, then the snapshot's **Restore → Multi-step restore**. That makes a new branch and leaves the live one alone.
- Then [put back rows](#put-back-rows) from it.
- Don't use **One-step restore** on production. When the branch is protected, that changes the database passwords, and every secret with one stops working.

## What a restore doesn't bring back

| What | Where it is | After a restore |
| --- | --- | --- |
| Profile pictures | R2 | A deleted picture stays deleted, so its owner uploads it again |
| Router keys | The classroom router | A key that's off stays off. One made since then still works but belongs to nobody: pick its owner or stop it on `/admin/tokens/keys` |
| Homework problems | The private homework repo | [Import them again](homework.md#checking-and-importing) if they changed |
| Sign-in limits | KV | Nothing to do |
| Secrets | Cloudflare and GitHub | Nothing to do |

## Before real people are in it

Ryan's, once, in Neon. Prices are from [Neon's plans](https://neon.com/docs/introduction/plans), December 2026.

1. **History window:** **Settings → Postgres → History window**, 7 days. It starts at 1 day, and 7 is the most on the Launch plan. $0.20 a month for each
   GB of changes it keeps.
2. **Protect production:** **Branches → the production branch → ⋮ → Set as protected**. Then nobody can delete the branch, or the project.
3. **Daily snapshots:** **Backup & Restore → Edit schedule → Daily** on production, kept 35 days. $0.09 a month for each GB.
4. **Practice once,** below.

## Practice

Do it on staging, with the made-up people. Hold merges to `main` meanwhile, because a deploy brings them back by itself. Staging's Worker is
`ctp-platform-staging`.

**Rows**

1. Count them and write down the time: `SELECT count(*) FROM profiles;`
2. Wait two minutes, then delete the mentors' profiles:

   ```sql
   DELETE FROM profiles USING users
   WHERE profiles."userId" = users.id AND users.role = 'MENTOR' AND users.email LIKE '%@example.com';
   ```

3. [Put them back](#put-back-rows) with `-t public.profiles`. Is the count the same?

**The whole database**

1. Write down the time and wait two minutes. Then break every made-up name: `UPDATE users SET name = 'Oops' WHERE email LIKE '%@example.com';`
2. [Replace the whole database](#replace-the-whole-database), with the pause and the sign-out.
3. Sign in. Are the names back?
4. Delete both extra branches.

Then fix whatever was wrong on this page, and write it down here:

| Date | Who | How long it took | What we changed |
| --- | --- | --- | --- |
| Not done yet | | | |
