// What the page sends when someone picks who has a role. Pure, for the page and the route.

import { z } from "zod";

/** `seen` is who the page showed there, so nobody undoes a pick they haven't seen: "left" for someone who isn't on the team anymore. `gives` is what the page said that whoever is picked has now and gives up for it. */
export const rolePickSchema = z.object({ teamId: z.string().min(1).max(64), sprint: z.number().int().min(1).max(20), role: z.string().min(1).max(40), member: z.string().min(1).max(64).nullable(), gives: z.array(z.string().min(1).max(40)).max(20).default([]), seen: z.string().min(1).max(64).nullable() });
export type RolePick = z.input<typeof rolePickSchema>;
