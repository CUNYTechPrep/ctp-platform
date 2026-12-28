// The database client for what runs in Node: scripts, the seed and the tests. It leaves out the same fields as the
// Worker's (lib/db.ts). Never import it in the app: its generated code doesn't run in a Worker.

import { PrismaClient } from "../generated/prisma-node/client";
import { PROTECTED_FIELDS } from "../generated/protected-fields";
import { createAdapter, type Db } from "./db";

/** The two clients come from one schema, and only their types don't know that. Whoever makes it disconnects it. */
export const createNodeClient = (databaseUrl: string, options: { max?: number } = {}): Db => new PrismaClient({ adapter: createAdapter(databaseUrl, options), omit: PROTECTED_FIELDS }) as unknown as Db;
