import { beforeEach, expect, it, vi } from "vitest";

import { AFTER_SIGN_IN } from "@/lib/auth/redirect";

const { getSession, goOnToCode } = vi.hoisted(() => ({ getSession: vi.fn(), goOnToCode: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect to ${to}`);
  },
}));
vi.mock("@/lib/auth/session", () => ({ getSession, goOnToCode }));
vi.mock("@/lib/auth/sign-in-options", () => ({ signInOptions: async () => ({ samples: null, turnstileSiteKey: null }) }));
vi.mock("@/app/sign-in/sign-in-view", () => ({ SignInView: () => null }));

const open = async () => (await import("@/app/page")).default();

beforeEach(() => getSession.mockReset());

it("sends someone who signs in at / to the same place as the sign-in page", async () => {
  getSession.mockResolvedValue(null);
  const view = (await open()) as { props: { next: string } };
  expect(view.props.next).toBe(AFTER_SIGN_IN);
  // Someone who used an email link goes on to type their code.
  expect(goOnToCode).toHaveBeenCalledWith(AFTER_SIGN_IN);
});

it("sends someone who's signed in to their dashboard", async () => {
  getSession.mockResolvedValue({ id: "session" });
  await expect(open()).rejects.toThrow(`redirect to ${AFTER_SIGN_IN}`);
});
