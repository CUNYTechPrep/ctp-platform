// Browser auth client for client components (sign-in form, user menu).
// Same origin as the app, so no base URL is needed. Server code must not import this.
import { magicLinkClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  plugins: [magicLinkClient()],
});
