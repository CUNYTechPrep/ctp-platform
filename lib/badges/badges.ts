// The badges a fellow can have: a level on the FE ladder, and one for each role
// they took on a team. Pure, shared by the pages and the routes.

import { z } from "zod";

import type { Role } from "../roles";
import { auditNoteSchema } from "../admin/audit-note";

/** Every fellow starts at the first one, so it's never given. They can still show it. */
export const LEVELS = [1, 2, 3, 4] as const;
export type Level = (typeof LEVELS)[number];

export const ROLE_BADGES = ["TPM", "DEVOPS", "SECURITY", "PLATFORM"] as const;
export type RoleBadgeKind = (typeof ROLE_BADGES)[number];

export type Badges = { level: Level; roles: RoleBadgeKind[] };
export type BadgeKind = "LEVEL" | RoleBadgeKind;
export type BadgeRow = { kind: BadgeKind; level: number | null; shown: boolean };

/** The level that someone's claims are for: the next one, and the last one at the end. */
export const goesFor = (level: Level): Level => LEVELS.find((one) => one === level + 1) ?? level;

const ROLE_BADGE_LABELS: Record<RoleBadgeKind, string> = { TPM: "TPM", DEVOPS: "DevOps", SECURITY: "Security", PLATFORM: "Platform" };
/** What each level is called, and what it means in a few words. */
export const LEVEL_NAMES: Record<Level, { name: string; about: string }> = {
  1: { name: "Building Foundations", about: "Where everyone starts" },
  2: { name: "Contributing", about: "You ship working features with some help" },
  3: { name: "Independent", about: "You own features start to finish" },
  4: { name: "Force Multiplier", about: "You make your team better" },
};
export const levelLabel = (level: Level) => `FE${level}`;
export const roleBadgeLabel = (role: RoleBadgeKind) => ROLE_BADGE_LABELS[role];

/** The name of a role badge that was written down. Null for anything else. */
export const badgeWord = (kind: string | null) => ROLE_BADGES.flatMap((role) => (role === kind ? [ROLE_BADGE_LABELS[role]] : []))[0] ?? null;

export function badgesFrom(rows: readonly Pick<BadgeRow, "kind" | "level">[]): Badges {
  const level = rows.find(({ kind }) => kind === "LEVEL")?.level;
  return { level: LEVELS.find((each) => each === level) ?? 1, roles: ROLE_BADGES.filter((role) => rows.some(({ kind }) => kind === role)) };
}

/** One badge to look at. Pictures are in public/badges. */
export type BadgeToSee = { kind: BadgeKind; label: string; picture: string; shown: boolean };

/** What the picture of a badge is, in words: its name for the alt text, and what the badge means. FE is Fellow Engineer. */
export function badgeInWords({ kind, label }: Pick<BadgeToSee, "kind" | "label">): { alt: string; about: string } {
  if (kind !== "LEVEL") return { alt: `${label} badge`, about: `For the ${label} role on a team. CTP staff or an instructor give it.` };
  const level = label.replace("FE", "");
  return { alt: `Fellow Engineer ${level} badge`, about: `Level ${level} of ${LEVELS.length} on the Fellow Engineer ladder. ${level === "1" ? "Every fellow starts here." : "CTP staff give it."}` };
}

const picture = (name: string) => `/badges/${name.toLowerCase()}.webp`;
const levelToSee = (level: Level, shown: boolean): BadgeToSee => ({ kind: "LEVEL", label: levelLabel(level), picture: picture(levelLabel(level)), shown });
const roleToSee = (role: RoleBadgeKind, shown: boolean): BadgeToSee => ({ kind: role, label: roleBadgeLabel(role), picture: picture(role), shown });

/** Whether somebody is on the ladder: a fellow, or someone who was one in a cohort. So a mentor isn't at FE1. */
export const isOnLadder = (roles: readonly Role[], cohortRoles: readonly Role[]) => roles.includes("FELLOW") || cohortRoles.includes("FELLOW");

/** The badges on someone's profile, the level first. Others get only the ones the owner shows. FE1 has no row until it's shown, so for the owner it follows from being on the ladder. */
export function badgesOnProfile(rows: readonly BadgeRow[], { isOwner, onLadder }: { isOwner: boolean; onLadder: boolean }): BadgeToSee[] {
  const mine = rows.filter(({ shown }) => isOwner || shown);
  const { level, roles } = badgesFrom(mine);
  const isShown = (kind: BadgeKind) => mine.some((row) => row.kind === kind && row.shown);
  return [...(mine.some(({ kind }) => kind === "LEVEL") || (isOwner && onLadder) ? [levelToSee(level, isShown("LEVEL"))] : []), ...roles.map((role) => roleToSee(role, isShown(role)))];
}

/** Every badge for the staff's list, with FE1 for someone who starts out. */
export const badgesForStaff = ({ level, roles }: Badges): BadgeToSee[] => [levelToSee(level, true), ...roles.map((role) => roleToSee(role, true))];

const level = z.union(LEVELS.map((each) => z.literal(each)));

/** One change. It says what the page showed, so nobody undoes a change they haven't seen. */
export const badgeChangeSchema = z.object({
  userId: z.string().min(1).max(64),
  change: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("LEVEL"), from: level, to: level }).refine(({ from, to }) => from !== to, "Pick another level."),
    z.object({ kind: z.enum(ROLE_BADGES), give: z.boolean() }),
  ]),
  note: auditNoteSchema,
});
export type BadgeChange = z.infer<typeof badgeChangeSchema>["change"];

/** Showing a badge, or hiding it. It names the badge they saw, so a level that came meanwhile isn't shown by accident. */
export const badgeShownSchema = z.object({ badge: z.string().max(20), shown: z.boolean() });

/** One step of a ladder. The page that draws it knows nothing about these levels, so another ladder can have its own names and pictures. */
export type LadderStep = { badge: BadgeToSee; name: string; about: string | null; is: "behind" | "here" | "ahead" };
export const ladderSteps = (now: Level): LadderStep[] =>
  LEVELS.map((level) => ({ badge: badgesForStaff({ level, roles: [] })[0]!, name: LEVEL_NAMES[level].name, about: LEVEL_NAMES[level].about, is: level < now ? "behind" : level === now ? "here" : "ahead" }));

/** One role badge on someone's own page: they have it, they met what it asks for and nobody gave it yet, or neither. */
export type RoleStop = { badge: BadgeToSee; is: "have" | "met" | "not yet" };
export const roleStops = (has: readonly BadgeToSee[], results: readonly { role: RoleBadgeKind; is: string }[]): RoleStop[] =>
  ROLE_BADGES.map((role) => ({ badge: roleToSee(role, true), is: has.some(({ kind }) => kind === role) ? "have" : results.some((one) => one.role === role && one.is === "met") ? "met" : "not yet" }));
