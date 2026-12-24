# Workers AI and Vectorize

The platform uses Workers AI for text embeddings (and later for AI-written
summaries and drafts) and Vectorize to store and search those embeddings, for
example for mentor matching ("Matching with embeddings" in the platform plan).

## Where they run

| Environment | `AI` | `VECTORIZE` |
| --- | --- | --- |
| Local (`pnpm dev`, `pnpm start`) and CI | not bound | not bound |
| Preview and staging | bound | index `ctp-profiles-staging` |
| Production | bound | index `ctp-profiles` |

They are only in `env.staging` and `env.production` in `wrangler.jsonc`.
Workers AI always runs on Cloudflare, even from `wrangler dev`, so binding it
at the top level would make every local run and the CI page-error gate need a
Cloudflare token. Vectorize has no local simulator.

So code must work without them: `getAi()` and `getVectorIndex()` throw an
`AiUnavailableError` that says where they run, and `aiAvailable()` lets a page
show a fallback (for example "Matching suggestions appear on staging") instead
of an error. Build and test the logic with the fakes and pure functions below,
then try it on your PR's preview URL.

## Code

| Path | What |
| --- | --- |
| `lib/ai/runtime.ts` | `getAi`, `getVectorIndex`, `aiAvailable`, `AiUnavailableError`, and small binding types that fakes can satisfy |
| `lib/ai/embeddings.ts` | `embedTexts` (BGE base, 768 dimensions, batches of 100), `upsertVectors`, `queryNearest`, `problemsWithVector` |
| `lib/ai/vectors.ts` | `cosineSimilarity`, `meanVector`, `centre`, `similarityMatrix`: pure maths for scoring and mean-centering |
| `lib/ai/ai.test.ts` | Examples of testing with a fake `AI` and a fake index |

```ts
import { aiAvailable, getAi, getVectorIndex } from "@/lib/ai/runtime";
import { embedTexts, queryNearest, upsertVectors } from "@/lib/ai/embeddings";

if (await aiAvailable()) {
  const [vector] = await embedTexts(await getAi(), [profileText]);
  const index = await getVectorIndex();
  await upsertVectors(index, [{ id: profile.id, values: vector, namespace: "fellow_profiles", metadata: { track: "WEB_DEV" } }]);
  const nearest = await queryNearest(index, vector, { topK: 5, namespace: "mentor_profiles" });
}
```

## Rules for what goes in

- Embed only text people wrote for this purpose (a matching questionnaire, a
  profile they chose to share). Resumes only by opt-in, as the plan says.
- Vectors are ids plus numbers. Metadata comes back with every match, so it
  holds only non-personal fields (track, cohort id, a yes/no). `upsertVectors`
  refuses metadata keys that look personal.
- Use one namespace per kind of thing (`fellow_profiles`, `mentor_profiles`),
  snake_case.
- Staging's index only ever holds vectors made from fake people.
- If someone deletes their profile, delete their vector (`deleteByIds`).

## Cost

Workers AI and Vectorize are billed on the Workers Paid plan. At the platform's
size (a few hundred people, a few thousand vectors) the plan's included amounts
cover the matching work. Workers AI is billed per use, so avoid calling it on
every page view: embed when a profile or questionnaire is saved, and store the
vector.

## One-time setup (Ryan)

```bash
pnpm exec wrangler vectorize create ctp-profiles-staging --dimensions=768 --metric=cosine
pnpm exec wrangler vectorize create ctp-profiles --dimensions=768 --metric=cosine
# Metadata indexes so queries can filter by these fields:
pnpm exec wrangler vectorize create-metadata-index ctp-profiles-staging --property-name=track --type=string
pnpm exec wrangler vectorize create-metadata-index ctp-profiles --property-name=track --type=string
```

The deploy token from [deploys.md](deploys.md) needs Workers AI and Vectorize
permissions too. The "Edit Cloudflare Workers" template doesn't include
Vectorize, so add **Account → Vectorize → Edit** and **Account → Workers AI →
Read** to the token.
