// The fields that the database clients leave out are the ones with a mark (scripts/protected-fields.mjs).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { PROTECTED_FIELDS } from "../../generated/protected-fields";
import { protectedFields } from "../protected-fields.mjs";
import { SCHEMA } from "./tables.mjs";

describe("what the database clients leave out", () => {
  it("has every field with a mark. If not, run pnpm db:generate", () => {
    expect(PROTECTED_FIELDS).toEqual(protectedFields(readFileSync(SCHEMA, "utf8")));
    expect(PROTECTED_FIELDS.user).toEqual({ email: true });
  });

  it("takes a new mark by itself, and not one that's only about changes, or on a whole table", () => {
    const schema = `/// @protected write\nmodel OpenOne {\n  id String @id\n  /// @protected\n  phone String?\n  /// @protected write\n  role String?\n  /// @open: a name\n  name String?\n  /// @protcted\n  typo String?\n  /// @protected\n  others Closed[]\n}\n/// @protected\nmodel Closed {\n  id String @id\n  /// @protected\n  code String?\n}\n`;
    expect(protectedFields(schema)).toEqual({ openOne: { phone: true, typo: true }, closed: { code: true } });
  });
});
