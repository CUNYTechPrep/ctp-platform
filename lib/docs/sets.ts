import { cache } from "react";

import { classPages } from "@/lib/auth/program";

/** What there is to read, in three sets. How to use the platform and how it's built are for everyone signed in. */
export type DocSet = "help" | "docs" | "class";

/** Which sets someone gets a link to. It's only the menu: the pages of each set check who opens them. */
export const loadDocSets = cache(async (): Promise<DocSet[]> => ["help", "docs", ...((await classPages()).docs ? (["class"] as const) : [])]);
