/**
 * The page with a team's whole plan, or null without the platform's address. It's the same for everyone: it opens on their own team.
 * @param {string | undefined} platform
 */
export function planAddress(platform) {
  if (!platform) return null;
  const url = URL.canParse(platform) ? new URL(platform) : null;
  if (url?.protocol !== "https:" || url.username || url.pathname !== "/" || url.search || url.hash) throw new Error("PLATFORM_URL should be only the platform's address, like https://platform.example.com");
  return `${url.origin}/me/team/plan`;
}
