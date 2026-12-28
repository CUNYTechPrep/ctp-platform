/// <reference types="vite/types/importMeta.d.ts" />
// Every feature that has something on the platform dashboard. A file in dashboards/ is enough, there's no list.

import type { Feature } from "./feature";

const FILES = import.meta.glob<Feature>("/dashboards/*.tsx", { eager: true, import: "default" });

/** `slug` is the name of its file, and the address of its view. */
export type Registered = Feature & { slug: string };
export const FEATURES: Registered[] = Object.entries(FILES)
  .map(([path, feature]) => ({ ...feature, slug: path.replace(/^.*\/|\.tsx$/g, "") }))
  .sort((a, b) => a.name.localeCompare(b.name));
