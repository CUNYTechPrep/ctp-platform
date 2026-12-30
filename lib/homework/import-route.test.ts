// The import route's own door: the token, the size and the shape. What it saves
// is covered in homework-db.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/admin/homework/import/route";

const TOKEN = "a-token-for-this-test";
const send = (body: BodyInit | null, authorization?: string) =>
  POST(new Request("https://platform.example/api/admin/homework/import", { method: "POST", body, headers: authorization ? { authorization } : {} }));
const answer = async (response: Response) => [response.status, ((await response.json()) as { error?: string }).error];

beforeEach(() => vi.stubEnv("HOMEWORK_IMPORT_TOKEN", TOKEN));
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/admin/homework/import", () => {
  it("is off without a token in the environment", async () => {
    vi.stubEnv("HOMEWORK_IMPORT_TOKEN", "");
    expect(await answer(await send("{}", "Bearer "))).toEqual([404, "not_found"]);
  });
  it("refuses a missing, wrong or misspelled token", async () => {
    for (const authorization of [undefined, "Bearer wrong", TOKEN, `Bearer ${TOKEN}x`]) expect(await answer(await send("{}", authorization))).toEqual([401, "unauthenticated"]);
  });
  it("refuses a body that is too big, not JSON or the wrong shape", async () => {
    expect(await answer(await send("x".repeat(16 * 1024 * 1024 + 1), `Bearer ${TOKEN}`))).toEqual([413, "too_large"]);
    expect(await answer(await send("{", `Bearer ${TOKEN}`))).toEqual([400, "bad_request"]);
    expect(await answer(await send("{}", `Bearer ${TOKEN}`))).toEqual([422, "validation"]);
  });
  it("names the folder with a mistake in it", async () => {
    const response = await send(JSON.stringify({ problems: [{ folder: "spring-2027/week-01/01-x", files: {} }] }), `Bearer ${TOKEN}`);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ errors: { "spring-2027/week-01/01-x": [expect.stringContaining("problem.md")] } });
  });
});
