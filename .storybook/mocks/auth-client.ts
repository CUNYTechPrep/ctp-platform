import { fn } from "storybook/test";

// Storybook stand-in for lib/auth/client (the Better Auth browser client). It
// never talks to a server: each method is a spy that resolves with no error by
// default. Stories change the result with mockImplementationOnce.
export const authClient = {
  signIn: {
    social: fn(async (_args: { provider: string; callbackURL?: string; errorCallbackURL?: string }) => ({
      error: null as { message?: string } | null,
    })),
    magicLink: fn(async (_args: { email: string; callbackURL?: string; errorCallbackURL?: string; fetchOptions?: { headers: Record<string, string> } }) => ({
      error: null as { message?: string; code?: string } | null,
    })),
  },
  signOut: fn(async () => ({ error: null as { message?: string } | null })),
};
