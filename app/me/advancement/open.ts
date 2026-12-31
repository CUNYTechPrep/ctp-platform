import { redirect } from "next/navigation";

import type { Db } from "@/lib/auth/store";
import type { BadgeToSee } from "@/lib/badges/badges";
import { advancementPages, type AdvancementPath } from "@/lib/dashboard/advancement-pages";
import type { HomeworkViewer } from "@/lib/homework/access";

import { openPage } from "../open-page";

/** Opens one of the pages about someone's own advancement, and loads only what's on it. Someone who doesn't have that one goes to the first one they have. */
export async function openAdvancement<T>(current: AdvancementPath, load: (db: Db, about: { viewer: HomeworkViewer; userId: string; now: Date }) => Promise<T>) {
  const { data, now, user, frame } = await openPage(
    "/me/advancement",
    async (db, { viewer, badges, userId, now }) => {
      const pages = advancementPages(viewer, badges);
      return pages.some(({ url }) => url === current) ? { elsewhere: null, pages, badges, own: await load(db, { viewer, userId, now }) } : { elsewhere: pages[0]!.url };
    },
    current,
  );
  if (data.elsewhere !== null) redirect(data.elsewhere);
  const { pages, badges, own } = data;
  return { own, badges, now, userId: user.id, onTeam: frame.pages.some(({ url }) => url === "/me/team"), frame: { pages, current, level: levelOf(badges) } };
}

const levelOf = (badges: readonly BadgeToSee[]) => badges.find(({ kind }) => kind === "LEVEL") ?? null;
