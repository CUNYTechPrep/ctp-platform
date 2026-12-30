import { cache } from "react";

import { isInProgram } from "@/lib/auth/program";
import { runsLocally } from "@/lib/auth/sign-in-options";

/** The docs, in three sets. How to use the platform is for everyone signed in. */
export type DocSet = "platform" | "development" | "class";

/** Which sets someone gets a link to. It's only the menu: the pages of each set check who opens them. */
export const loadDocSets = cache(async (): Promise<DocSet[]> => {
  if (!(await isInProgram())) return ["platform"];
  return (await runsLocally()) ? ["platform", "development", "class"] : ["platform", "class"];
});
