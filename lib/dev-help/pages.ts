/// <reference types="vite/types/importMeta.d.ts" />
// Every page of the development help: the files in docs/ as they are, and the design system pages. Only the pages and
// the search of the development help import this, and scripts/dev-help/plugin.ts keeps it out of a deployed platform.

import { addressOf, DEV_HELP } from "./links";
import { devMenu } from "./menu";
import { readDoc, type DevDoc } from "./text";

const DOCS = import.meta.glob<string>("/docs/**/*.md", { query: "?raw", import: "default", eager: true });
const DESIGN = import.meta.glob<string>("/content/dev-help/design/*.mdx", { query: "?raw", import: "default", eager: true });

export type DevHelpPage = DevDoc & { url: string; /** Its place in the repo. */ file: string; text: string };

const pageOf = (path: string, text: string, url: string): DevHelpPage => ({ ...readDoc(text), url, file: path.slice(1), text });

export const DEV_PAGES: DevHelpPage[] = [
  ...Object.entries(DOCS).map(([path, text]) => pageOf(path, text, addressOf(path.slice(1)))),
  ...Object.entries(DESIGN).map(([path, text]) => pageOf(path, text, `${DEV_HELP}/design${path.replace(/^.*\/|\.mdx$/g, "").replace(/^(?!index$)/, "/").replace(/^index$/, "")}`)),
];

export const START = { url: DEV_HELP, title: "Development help" };
export const DEV_MENU = devMenu([START, ...DEV_PAGES]);
export const findPage = (slug: readonly string[]) => DEV_PAGES.find(({ url }) => url === [DEV_HELP, ...slug].join("/"));
