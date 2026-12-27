import { afterEach, describe, expect, it, vi } from "vitest";

const withDb = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ withDb }));

import { GET } from "../app/api/health/route";

const url = (query = "") => `http://localhost/api/health${query}`;

afterEach(() => {
  vi.restoreAllMocks();
  withDb.mockReset();
});

describe("GET /api/health", () => {
  it("answers without touching the database by default", async () => {
    const res = await GET(new Request(url()));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(withDb).not.toHaveBeenCalled();
  });

  it("ignores other query values and does not run the check", async () => {
    const res = await GET(new Request(url("?check=1")));
    expect(await res.json()).toEqual({ ok: true });
    expect(withDb).not.toHaveBeenCalled();
  });

  it("runs the database check when asked with check=db", async () => {
    withDb.mockResolvedValue(undefined);
    const res = await GET(new Request(url("?check=db")));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: "up" });
    expect(withDb).toHaveBeenCalledTimes(1);
  });

  it("returns 503 with a fixed body and logs only the error name when the check fails", async () => {
    withDb.mockRejectedValue(new Error("connect ECONNREFUSED postgresql://ctp:secret@host"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await GET(new Request(url("?check=db")));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, db: "down" });
    expect(errorSpy).toHaveBeenCalledWith(expect.objectContaining({ problem: "database.health.down", error: "Error" }));
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("secret");
  });
});
