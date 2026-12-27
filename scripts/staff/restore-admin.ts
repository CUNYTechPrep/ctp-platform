// Makes one person on staff an Admin, for when there's no Admin who can (docs/permissions.md).
//
//   pnpm staff:restore-admin their-github-login            says who it would be
//   pnpm staff:restore-admin their-github-login --save     saves it to DATABASE_URL

import "dotenv/config";

import { PrismaClient } from "../../generated/prisma-node/client";
import { restoreAdmin } from "../../lib/admin/restore-admin";
import type { Db } from "../../lib/auth/store";
import { createAdapter } from "../../lib/db";

const args = process.argv.slice(2);
const login = args.find((arg) => !arg.startsWith("--"));
if (!login) throw new Error("Say whose GitHub login, for example: pnpm staff:restore-admin their-github-login");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set.");

const save = args.includes("--save");
const db = new PrismaClient({ adapter: createAdapter(databaseUrl) });
const result = await restoreAdmin(db as unknown as Db, login, { save }).finally(() => db.$disconnect());
if (!result.ok) throw new Error(result.message);
if (!result.changed) console.log(`${result.name} is an Admin already.`);
else console.log(save ? `Saved. ${result.name} is an Admin now.` : `This would make ${result.name} an Admin. Add --save to save it.`);
