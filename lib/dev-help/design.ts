// The design system pages as components. Their words for the menu and the search come from pages.ts.

import { loader } from "fumadocs-core/source";
import { pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";
import { z } from "zod";

export const designDocs = defineDocs({
  dir: "content/dev-help/design",
  docs: { schema: pageSchema.extend({ title: z.string(), description: z.string() }) },
});

export const designSource = loader(designDocs.toFumadocsSource(), { baseUrl: "/dev-help/design" });
