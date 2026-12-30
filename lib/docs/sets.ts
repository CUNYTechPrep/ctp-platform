import { cache } from "react";

import { classPages, isInProgram } from "@/lib/auth/program";
import { runsLocally } from "@/lib/auth/sign-in-options";

/** The docs, in three sets. How to use the platform is for everyone signed in. */
export type DocSet = "platform" | "development" | "class";

/** Which sets someone gets a link to. It's only the menu: the pages of each set check who opens them. */
export const loadDocSets = cache(async (): Promise<DocSet[]> => {
  const [inProgram, { docs }] = await Promise.all([isInProgram(), classPages()]);
  return ["platform", ...(inProgram && (await runsLocally()) ? (["development"] as const) : []), ...(docs ? (["class"] as const) : [])];
});
