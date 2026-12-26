// The words a fellow reads when a save is refused, from the route to the page.
// What gets saved is covered in work-db.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PUT } from "@/app/api/homework/items/[id]/draft/route";
import { sendTo } from "@/components/homework/use-draft";

import type { DraftPatch } from "./draft-saver";

vi.mock("@/lib/homework/fellow-request", () => ({
  withFellow: (_request: Request, use: (fellow: object) => Promise<Response>) => use({ db: {}, userId: "me", place: {} }),
}));

beforeEach(() => void vi.stubGlobal("fetch", (path: string, init: RequestInit) => PUT(new Request(new URL(path, "https://platform.example"), init), { params: Promise.resolve({ id: "item" }) })));
afterEach(() => void vi.unstubAllGlobals());

const send = sendTo({ itemId: "item", versionId: "version", userId: "me" }, () => false);
const save = (patch: DraftPatch) => send({ ...patch, expectedUpdatedAt: null, saveId: "save.1" });

describe("a save that's refused", () => {
  it("says what the limit is, or that it's too long", async () => {
    expect(await save({ body: "x".repeat(50_001) })).toEqual({ status: 422, message: "That's longer than the 50,000 characters that fit." });
    expect(await save({ body: "x".repeat(600_001) })).toEqual({ status: 413, message: "That's too long to save. Shorten it and it'll save again." });
  });

  it("asks for a reload when this page is out of date", async () => {
    expect(await save({ drawing: [] } as DraftPatch)).toEqual({ status: 422, message: "This exercise can't be answered that way. Copy your work and reload the page." });
  });
});
