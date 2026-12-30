import { afterEach, expect, it, vi } from "vitest";

import { sendChange } from "../../app/teaching/attendance/send-change";

const answers = (...list: (number | null)[]) => {
  const fetcher = vi.fn(async (_address: string, _init: RequestInit) => {
    const status = list.shift();
    if (status == null) throw new TypeError("no connection");
    return Response.json(status === 200 ? { sheet: { id: "c" } } : {}, { status });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
};
afterEach(() => vi.unstubAllGlobals());

it("tries a mark once more without an answer, and gives up after that", async () => {
  const fetcher = answers(null, 200);
  expect(await sendChange("c", { do: "everyone-here" })).toMatchObject({ ok: true });
  expect(fetcher).toHaveBeenCalledTimes(2);
  // None of them waits forever.
  expect(fetcher.mock.calls[0]).toEqual([expect.any(String), expect.objectContaining({ signal: expect.any(AbortSignal), keepalive: true })]);
  const twice = answers(503, null);
  expect(await sendChange("c", { do: "everyone-here" })).toEqual({ ok: false, lost: true, message: expect.stringContaining("Keep this page open and try again.") });
  expect(twice).toHaveBeenCalledTimes(2);
});

it("doesn't say that a mark wasn't saved when only the second try was refused", async () => {
  for (const [status, words] of [[401, "You're signed out, so that may not be saved."], [409, "We can't tell if that was saved."]] as const) {
    answers(null, status);
    expect(await sendChange("c", { do: "everyone-here" })).toEqual({ ok: false, lost: true, message: expect.stringContaining(words) });
  }
  answers(401);
  expect(await sendChange("c", { do: "everyone-here" })).toEqual({ ok: false, message: expect.stringContaining("wasn't saved") });
});

it("sends an answer, an excuse, a confirmation, opening again and what the server refused only once", async () => {
  for (const change of [{ do: "confirm" }, { do: "open-again" }, { do: "answer", userId: "a", approve: true, askedAt: "2027-02-13T15:00:00.000Z" }, { do: "excuse", userId: "a", excused: false }, { do: "camera-excuse", userId: "a", excused: false }] as const) {
    const fetcher = answers(503, 200);
    expect(await sendChange("c", change)).toMatchObject({ ok: false });
    expect(fetcher).toHaveBeenCalledTimes(1);
  }
  const fetcher = answers(409, 200);
  expect(await sendChange("c", { do: "everyone-here" })).toMatchObject({ ok: false });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("gives the class along when the second try is refused, so the page can see if the first one was saved", async () => {
  const sheet = { id: "c" };
  const fetcher = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 503 })).mockResolvedValueOnce(new Response(JSON.stringify({ message: "This class is confirmed.", sheet }), { status: 409 }));
  vi.stubGlobal("fetch", fetcher);
  expect(await sendChange("c", { do: "everyone-here" })).toMatchObject({ ok: false, lost: true, sheet });
});
