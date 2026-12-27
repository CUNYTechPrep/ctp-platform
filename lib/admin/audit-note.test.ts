import { describe, expect, it } from "vitest";

import { auditNoteSchema, MAX_AUDIT_NOTE, saysWhy } from "./audit-note";

const saved = (note: unknown) => auditNoteSchema.safeParse(note).data;

describe("the note on an audit entry", () => {
  it("is saved as they wrote it, without the space around it and what nobody can see", () => {
    expect(saved("  Asked to stop.\r\n\n\n\nTold us on Friday. ")).toBe("Asked to stop.\n\nTold us on Friday.");
    expect(saved("<b>José</b> \u0000\u202ekept\u0007 👩‍💻")).toBe("<b>José</b> kept 👩‍💻");
    for (const nothing of [undefined, "", " \n\u0000 "]) expect(saved(nothing)).toBeUndefined();
  });

  it("has an end", () => {
    expect(saved("x".repeat(MAX_AUDIT_NOTE))).toHaveLength(MAX_AUDIT_NOTE);
    for (const wrong of ["x".repeat(MAX_AUDIT_NOTE + 1), null, 5, ["why"]]) expect(auditNoteSchema.safeParse(wrong).success).toBe(false);
  });

  it("has to say something when it's needed", () => {
    for (const little of [undefined, "", ".", "    ok    ", "\u202e\u202e\u202e\u202e\u202e"]) {
      expect(saysWhy(little)).toBe(false);
      expect(saysWhy(little, false)).toBe(true);
    }
    expect(saysWhy("Asked to stop")).toBe(true);
  });
});
