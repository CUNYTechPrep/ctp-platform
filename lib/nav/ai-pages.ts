import { can, isOnStaff, type Permission, type Who } from "../permissions";
import type { NavLink } from "./links";

/** Every page about AI for staff, and what someone needs for it. */
export const AI_PAGES = [
  { url: "/admin/tokens", title: "Use", needs: "tokens.view" },
  { url: "/admin/tokens/keys", title: "Keys", needs: "tokens.view" },
  { url: "/admin/tokens/limits", title: "Limits and voices", needs: "router.limits" },
  { url: "/admin/tokens/backends", title: "Backends", needs: "router.accounts" },
  { url: "/admin/tokens/billing", title: "Billing", needs: "billing.view" },
] as const satisfies readonly (NavLink & { needs: Permission })[];
/** An owner on staff can open the backends page too, without the permission for all of them. */
export const aiPagesFor = (who: Who & { ownsBackend?: boolean }) => AI_PAGES.filter(({ url, needs }) => can(who, needs) || (url === "/admin/tokens/backends" && isOnStaff(who) && who.ownsBackend === true));
