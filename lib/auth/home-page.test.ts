import { expect, it, vi } from "vitest";

import { AFTER_SIGN_IN } from "@/lib/auth/redirect";

vi.mock("next/link", () => ({ default: () => null }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => null }));
vi.mock("@/lib/auth/program", () => ({ isInProgram: async () => false }));
vi.mock("@/lib/auth/sign-in-options", () => ({ signInOptions: async () => ({ samples: null, turnstileSiteKey: null }), runsLocally: async () => false }));
vi.mock("@/app/sign-in/sign-in-view", () => ({ SignInView: () => null }));

it("sends someone who signs in on the home page to the same place as the sign-in page", async () => {
  const { default: HomePage } = await import("@/app/page");
  const view = (await HomePage()) as { props: { next: string } };
  expect(view.props.next).toBe(AFTER_SIGN_IN);
});
