import { describe, expect, it } from "vitest";
import { Role as PrismaRole } from "../generated/prisma/enums";
import { ROLES } from "./roles";

// Guards against drift between the Prisma Role enum (prisma/schema.prisma)
// and the TypeScript role list used by the UI. Order matters too.
describe("Role enum", () => {
  it("matches lib/roles.ts ROLES exactly, in order", () => {
    expect(Object.values(PrismaRole)).toEqual([...ROLES]);
  });
});
