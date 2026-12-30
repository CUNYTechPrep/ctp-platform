import { loader } from "fumadocs-core/source";
import { pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";
import { z } from "zod";

import { AUDIENCES } from "./audience";

// `for` has no default. A page that doesn't say who it's for stops the build.
export const docs = defineDocs({
  dir: "content/docs",
  docs: { schema: pageSchema.extend({ title: z.string(), description: z.string(), for: z.union([z.enum(AUDIENCES), z.array(z.enum(AUDIENCES)).min(1)]) }) },
});

export const source = loader(docs.toFumadocsSource(), { baseUrl: "/docs" });
