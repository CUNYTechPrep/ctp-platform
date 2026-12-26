// Vite plugin for the stories on the design system page.
//
// - `storybook/test` becomes a stand-in, so no test code goes to anyone's browser.
// - A story file has the code of each of its examples (code.ts), for "Show code".
// - A story file says in which order its stories are written. Without that they
//   come in the order of the alphabet, like everything imported from a module.

import { relative } from "node:path";
import { fileURLToPath } from "node:url";

import type { Plugin } from "vite";

import { storyCode } from "./code";

const STAND_IN = fileURLToPath(new URL("../../lib/stories/test-stand-in.ts", import.meta.url));
const ROOT = fileURLToPath(new URL("../..", import.meta.url));

export const storyOrder = (code: string) => [...code.matchAll(/^export const (\w+): Story(?:Obj)?\b/gm)].map((match) => match[1]!);

export function stories(): Plugin {
  return {
    name: "ctp:stories",
    enforce: "pre",
    resolveId: (id) => (id === "storybook/test" ? STAND_IN : null),
    transform(code, id) {
      if (!id.endsWith(".stories.tsx")) return null;
      return { code: `${code}\nexport const __namedExportsOrder = ${JSON.stringify(storyOrder(code))};\nexport const __code = ${JSON.stringify(storyCode(code, relative(ROOT, id).replaceAll("\\", "/")))};\n`, map: null };
    },
  };
}
