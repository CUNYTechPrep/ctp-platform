# Workers AI, Vectorize and Haiku

The platform has Workers AI for text embeddings (and later for AI-written
summaries and drafts) and Vectorize to store and search those embeddings, for
example for mentor matching ("Matching with embeddings" in the platform plan). No page uses them yet.

Text from Haiku comes another way, through CTP's classroom router. See
[the classroom router](#the-classroom-router).

## Where they run

| Environment | `AI` | `VECTORIZE` |
| --- | --- | --- |
| Local (`pnpm dev`, `pnpm start`) and CI | not bound | not bound |
| Staging | bound | index `ctp-profiles-staging` |
| Production | bound | index `ctp-profiles` |

They are only in `env.staging` and `env.production` in `wrangler.jsonc`.
Workers AI always runs on Cloudflare, even from `wrangler dev`, so binding it
at the top level would make every local run and the CI page-error gate need a
Cloudflare token. Vectorize has no local simulator.

So code must work without them: `getAi()` and `getVectorIndex()` throw an
`AiUnavailableError` that says where they run, and `aiAvailable()` lets a page
show a fallback (for example "Matching suggestions appear on staging") instead
of an error. Build and test the logic with the fakes and pure functions below,
then try it on staging once your PR is merged.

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

## The classroom router

Homework hints, the interviewer, finding good turns for the weekly entry, and describing a drawing ask Haiku through CTP's classroom router, which keeps the
provider's key and the spending cap. `lib/ai/classroom-router.ts` is the only
code in the app that asks it for text, in OpenAI's chat format, for Claude too. The TPM brief has a script of its own ([tpm-brief.md](tpm-brief.md)).

| Setting | What it is |
| --- | --- |
| `CLASSROOM_ROUTER_URL` | The address up to `/v1`, for example `https://router.example/v1`. Whoever makes a key for themselves sees it next to the new key |
| `CLASSROOM_ROUTER_KEY` | The platform's own key there. A secret |
| `CLASSROOM_ROUTER_MODEL` | What Haiku is called there |

With one missing, `getRouter()` gives `null` and the page shows what an
instructor wrote. That is how CI runs, and a fresh clone.

What each request asks of the router:

- `POST {CLASSROOM_ROUTER_URL}/chat/completions` with a Bearer key
- `response_format` with a JSON schema, because every reply is checked by its parts. The
  router has to pass this on to Claude: the shape isn't in the instructions too
- `cache_control` on the start of the instructions, when that's the same in every request
  (`fixed` in `lib/ai/classroom-router.ts`). Claude keeps it for 5 minutes, and reading it costs
  a tenth of the input price. Putting it there costs 1.25 times the price, so it pays when about
  one request in five finds it. Nothing about one fellow goes in that part. Under 512 tokens
  Haiku 5.5 doesn't keep it. A router that doesn't know the mark sends the same text without it
- `reasoning_effort: "low"`, so thinking stays cheap. A router can leave it out.
  Then Haiku thinks more, and a reply that runs out of room is thrown away for the
  written version
- `max_tokens: 3000`, thinking included
- `usage` in the answer, with thinking counted. It's saved with each hint and reply.
  `prompt_tokens_details.cached_tokens` is what Claude read from its cache, and
  `cache_write_tokens` what it put there. We never guess them: without them it's saved as null, and
  the page says "Not reported"

Everyone's requests share one key. After a 429 or a 5xx the Worker waits a second
and tries once more. After that the fellow gets the written version. A message, a log or a drawing has none, so they send it again.

### What it used

Fellows see their daily limits on their dashboard (`lib/homework/limits-today.ts`), counted with the
same filters that enforce them. `lib/homework/quota.ts` has the projection and when it warns.

`lib/ai/token-use.ts` adds up the saved tokens. Staff see the whole platform at `/admin/tokens`, with [Brainstorm](brainstorm.md) by team and week,
and instructors see each piece of homework at the bottom of `/homework`. A fellow sees
only their own, on their dashboard, and staff see it on that fellow's private page (`lib/ai/help-use.ts`). A hint from the
interviewer is saved twice, as a hint and as a line of the chat, and counts once. A message that
got no answer, or that sounded like someone is in trouble, isn't saved, so its tokens
are missing. The router's own count is the one to pay by.

Those still count as a try. `lib/homework/ai-tries.ts` counts every time the interviewer, finding good turns or a
described drawing asks Haiku, before it's asked, and never gives one back. At 150 a day it stops until tomorrow, as at the
other daily limits. That's more than those add up to. `ai_tries` has only the number and the day, never why.
Hints from **Get a hint** have no tries to give back, so their own limit is enough. **I'm stuck** in the chat takes a try.

**Voice** is on the same pages, and in no sum of tokens. `saveVoiceUse` in `lib/ai/voice-use.ts` saves one row in `voice_uses`
for each reply read out loud and each question asked out loud, with the numbers the router reported: characters and credits, or
seconds of audio and an estimated cost. Call it once the router answered, with what it said, and leave out what it didn't say.
That's null and shows as "Not reported". It never takes the audio or the words. `loadPlatformVoice` and `loadVoiceOf` count them, with the
same rules about who sees what as for tokens.

### What coding spent

Fellows code with an agent on a router key of their own, with a budget for each calendar month
in UTC. `lib/ai/classroom-router-usage.ts` reads what each key spent, for `/admin/tokens/keys` and
for the fellow's own dashboard.

The pages call this kind of key Coding. The router only answers in OpenAI's format for now. So a key
works in tools that can use that, such as OpenCode, and not in Claude Code itself.

| Setting | What it is |
| --- | --- |
| `CLASSROOM_ROUTER_USAGE_URL` | The full address of the router's list of keys, for example `https://router.example/admin/keys` |
| `CLASSROOM_ROUTER_USAGE_TOKEN` | The router's read-only token, which the router calls `ADMIN_READ_TOKEN`. A secret |
| `CLASSROOM_ROUTER_CREATE_TOKEN` | Only for creating keys. The router's create-only token, which the router calls `ADMIN_CREATE_TOKEN`. A secret |
| `CLASSROOM_ROUTER_PAUSE_TOKEN` | Only for pausing keys and turning them off. The router's pause-only token, which the router calls `ADMIN_PAUSE_TOKEN`. A secret |
| `CLASSROOM_ROUTER_BACKENDS_TOKEN` | Only for the accounts behind the router, their limits and what uses them. The router's token for that, which the router calls `ADMIN_BACKENDS_TOKEN`. A secret |
| `CLASSROOM_ROUTER_VOICES_TOKEN` | Only for the voices that apps can speak with. The router's token for that, which the router calls `ADMIN_VOICES_TOKEN`. A secret |
| `CLASSROOM_ROUTER_SCOPES_TOKEN` | For taking models off a key, and for making a fellow's key for [a partner's backend](#backends-that-partners-bring). The router's token for that, which the router calls `ADMIN_SCOPES_TOKEN`. A secret |
| `CLASSROOM_ROUTER_BROUGHT_TOKEN` | Only for [the backends that partners bring](#backends-that-partners-bring). The router's token for that, which the router calls `ADMIN_BROUGHT_TOKEN`. A secret |
| `CLASSROOM_ROUTER_LIMITS_TOKEN` | Only for reading and setting the limits. The router's token for that, which the router calls `ADMIN_LIMITS_TOKEN`. A secret |

- `/admin/tokens/billing` adds up the same estimates for each account at Anthropic, next to what Cloudflare bills: [billing.md](billing.md)
- The pages about tokens share a menu, in `app/admin/tokens/tokens-frame.tsx`. A new page goes there, and checks for itself who may open it
- It only sends a `GET`, and keeps the answer for a minute. It takes `id`, `name`, `scopes`,
  `expires`, `state`, `shares`, `budgets` and `prompt_tokens`, and for a key with `code` in `scopes` also `code_usd_used_this_month` and
  `code_usd_per_month`
- `budgets` has what the key used of each part and its limit now. The pages show only the parts in the key's `scopes`,
  and the hourly limit for Claude when one of them is text or images. A `limit` of null is no limit. When a part is
  missing, the page says that it doesn't know, and never shows a zero
- `loadHelpUse` gives a page only that fellow's own keys, and only to them and staff
- **Never put the router's admin token here.** It can do everything, also delete keys. The read-only one opens
  this list, the create-only one makes keys, the pause-only one stops them, and the limits one sets the limits. None can do anything else. They go in a
  header, from the server, never in the address
- Staff say on `/admin/tokens/keys` which person or team owns which key. `router_keys` has a UUID of ours and
  the router's id for a key, never the key. The router doesn't know the UUID, and no request to it has one
- With a setting missing, or no answer in 3 seconds, the pages say the numbers aren't available
- The router has one total for the month, so the graph is a straight line at the average pace
- **Each key** on `/admin/tokens` is from `lib/ai/router-usage.ts`: a `GET` with the same token to `/admin/usage`, next to
  the list of keys. It shows tokens in and out, and what was read from the cache and put there, by model, person or key.
  `lib/ai/usage-table.ts` filters and sorts it, and keeps the choices in the address. A name in the table links to what's in
  it: a model or a person by key, and a key by model. A filter gives the same address. `/admin/tokens` asks for the same by day
- The router gives null for a cached count that the model's provider didn't report, and in `cached_read_of` the tokens in that
  came with one. The page says "Not reported" for null, and counts the share only from `cached_read_of`. An older router
  has no `cached_read_of`, so a 0 from it is "Not reported" too

### Creating a key

Staff press **Create key** on `/admin/tokens/keys`, and pick a person, a last day and the models that the key works for, from the ones this person may use ([below](#which-models-someone-may-use)). `lib/ai/create-router-key.ts` sends a `POST` to `CLASSROOM_ROUTER_USAGE_URL` with the
create-only token, and links the new key to them. Somebody can have more than one, and they share their limits (see below).

- The key is in the answer to that one request, and staff see it once. It's never saved or logged
- `audit_logs` gets `router_key.create_asked` before the router is asked, with the kind, the key's name in the router,
  the last day (null for none) and whether it shares its limits or has its own. If that can't be written, no key is made. Then `router_key.created`, with the
  key's id and the end the router gave it, or `router_key.create_refused`. Without one of those, the answer was
  unclear, or the database stopped. Staff still get a key that was made, and see what's missing
- One owner gets one new key at a time, whoever asks. Before `create_asked` is written, `notNow()` looks for a key that's still being made
- A key that didn't get the limits of their other ones is turned off again, and nobody sees it. When that fails too, staff see its name in the router
- Fellows, staff, and TAs and instructors of a cohort that's still going can have a key. Nobody else can, and
  the server checks it (`lib/ai/router-keys.ts`)
- The router gets the whole list of models as `scopes`, and the answer has to have the same ones. An older router makes a key for `code` alone, or for
  models without `code`. One that answers `GET /admin/models` can do both on one key, which `canMix()` asks once a minute
- No key opens an `/admin` address, so a key can't make another key
- The key's name in the router is its kind and eight random characters, never a person's name
- If the router doesn't answer clearly, there may be a key that nobody has. The audit log has its name. Find it on `/admin/tokens/keys` and turn it off there
- The last day starts as the next May 15. The router gets `expires`, the midnight after that day in New York, and
  refuses the key from then on. It can't be changed later. A router without support for `expires` makes a key
  without an end, and staff see that (`lib/ai/key-dates.ts`)
- For **No last day** the router gets `expires: null`. Without `expires` it picks a last day itself, so a key can't
  go on forever by mistake
- The router makes only so many keys with this token in a day, and lets only so many work at once. Above that it
  answers 429, and staff see that there's no new key for now
- The platform can't delete a key. Turn it off instead
- Without `CLASSROOM_ROUTER_CREATE_TOKEN` there's no button

### Which models someone may use

A person or a team can only get a key for models they may use. `lib/ai/models.ts` has the names and who starts with what, and
`lib/ai/model-grants.ts` changes it. [The record](adr/2026-12-27-models-for-each-person-and-team.md) says why.

- **At the start:** Coding, Text and Summaries. A team has Text and Summaries, because Coding is for one person. Staff have everything
- **Who changes it:** whoever handles that person's or team's keys. On `/admin/people` for the ones they picked, with **Models**, and for teams on the
  page with the teams of a cohort. A change is a list to give and a list to take away. A model in neither stays as it is for each of them
- **Where it is:** `model_grants` has the whole list for whoever got a change. Without a row it's the list for the start
- **Giving** one changes no key. They make a new one for it
- **Taking one away** takes it off their keys first, also paused ones, and is saved after the router confirmed each key. When the router refuses or
  doesn't answer, what they may use stays as it was. It sends a `PUT` with the models that are left to `<CLASSROOM_ROUTER_USAGE_URL>/<id>/scopes`, and
  never one that the key didn't have. A key that doesn't work for coding anymore counts as one for the models from then on
- **A key without its details** in the router's list, like one without `scopes`, isn't gone. Then nothing is saved. Only one that isn't in the list at all is
- **Two changes at once** for the same person or team take turns. The second waits up to 15 seconds, and then starts from what the first one left.
  `model_changes` has a row for whoever goes first (`lib/ai/model-claim.ts`). It's not a lock in a transaction, because a request has one database connection.
  The row ends by itself after a minute, and stays that long when the router gave no clear answer. A key can't move to someone else meanwhile
- **Before it's saved** the router is asked for the keys again. When one still works for something it shouldn't, nothing is saved
- **When someone stops being staff** their list goes, and they start again with what everyone has. That's in the audit log too when they had no list.
  If they keep their keys because they still teach, those lose the other models first, the same way. When the router doesn't confirm it, they stay on staff.
  It's the same for someone without a key, so a first one that's being made for them can't come out with more
- **A key that goes to someone else** can work for more than they may use. Staff read that before they save it, and the server checks that they did
  in the same step as the move.
  When the router doesn't say what the key works for, it stays where it is
- **While a key is being made** for them, nothing is saved. It takes the same lock as a new key, so no key is made with what they could use before
- **Keys from before** keep what they have. `/admin/tokens/keys` says which ones work for more than their owner may use. Take that model away to take it off
- `audit_logs` gets `router_key.models_change_asked`, then `router_key.models_changed` or `router_key.models_change_refused` for each key, and
  `router_key.grant_changed` for the person or team. With only `models_change_asked`, the router gave no clear answer or we couldn't write it down, so
  look at what the key works for now. Taking a model off a key from before, for someone who may not use it anyway, has no `grant_changed`
- **Who may change it** is asked again right before the first key changes, and when it's saved, because a change can wait for others
- Without `CLASSROOM_ROUTER_SCOPES_TOKEN`, or on an older router, a model can only be taken from someone who has no key for it. Turn that key off first

### Keys that people make themselves

`/me/ai` has the keys of whoever is signed in and of the teams they're on, and `/me/keys/new` makes one. `lib/ai/own-keys.ts` has the rules, and
[the record](adr/2026-12-27-people-make-their-own-keys.md) says why.

- **Who:** fellows, TAs, instructors and staff for themselves. For a team, a fellow who's on it now and wasn't dropped. It's checked before the
  router is asked, and again in the transaction that links the key. A key that can't be linked is turned off, and nobody sees it
- **Shared limits:** a new key sends `shares_with`, the router's id of the first key of that person or team. The router says `shared_limits: true` in its
  list when it knows that. An older one doesn't, and then nobody can make a second key here. A key without the `shares` we asked for is turned off
- **Limits of its own, for staff:** someone on staff can ask for a key that doesn't share, with `limits` in the request
  ([the record](adr/2026-12-27-staff-keys-with-their-own-limits.md)). It starts with the limits of every key. Whoever has `keys.staff` can set others in the
  same form, with a note for the audit log. The router gets those before anyone sees the key, and when it doesn't take them the key is turned off again.
  The same goes for a key that isn't theirs anymore by then. Without `keys.staff` it starts with the lowest limit that staff set on one of their keys,
  and when the router doesn't say what those are there's no new key.
  It works with a router that can't share limits too. A key like this uses the usual backend, and not the one of their first key
- **How many:** `MOST_KEYS` working ones, and ten new ones in a day. The router's own cap for a day is for everyone together
- **A paused key** stops them from making a new one, and from turning that key off. Otherwise they could go around staff
- **Shown once:** the key is in the answer to `POST /api/me/keys` and then only in that page's memory. The page asks before they leave
- **Turning one off** is `POST /api/me/keys/off`, with our UUID. The router's id never goes to the page
- They pick a name, which staff see too. The router never gets it. Removing the account takes the names off the keys. The audit log keeps the name in the entry about making it
- Refusals don't say which backend is full or by how much. That's for staff
- **A key that shares can't go to someone else.** `sharedRefusal()` asks the router at that moment, and not the list that pages keep for a minute.
  When the router doesn't answer, or doesn't list the key, it stays where it is. One that's not in the list can still be taken off its owner
- A key that shares its limits also uses the backend of the first one, so `backend_keys` gets a row for it. When staff move one, all of them move
- When you count money, count each set of limits once: `perLimits()` in `lib/ai/code-use.ts`

### Pausing a key, or turning it off

**Change**, **Stop** on `/admin/tokens/keys` works on every key the router has, also one that isn't linked to anyone.
`lib/ai/stop-router-key.ts` sends a `POST` to `<CLASSROOM_ROUTER_USAGE_URL>/<id>/state` with the pause-only token.

- `paused` can be resumed, but not for a fellow who was dropped from their cohort. A drop and finishing a cohort pause keys the same way ([cohorts.md](cohorts.md#router-keys-at-the-end)). `router_keys` remembers which of the two it was, until anything else changes the key. `off` is for good: only the router's admin token can turn the key on again
- A key can be a team's instead of a person's. The staff of the team's track stop it, and nothing that happens to someone on the team does ([teams.md](teams.md#a-teams-key))
- Nothing is deleted. The key stays in the router's list and usage reports, in our tables and in `router_keys`, and
  what it used still counts. An expired key is the same
- `audit_logs` gets `router_key.change_asked` before the router is asked, and if that can't be written, nothing is sent and
  staff see that the key still works. Then `router_key.paused`, `router_key.resumed`, `router_key.turned_off` or
  `router_key.change_refused` says what came of it. Without one of those, the answer was unclear, or the database stopped
- It can take a minute until every place the router runs in has the change
- Without `CLASSROOM_ROUTER_PAUSE_TOKEN` there's no button
- Removing someone's account turns off all their keys first, so for someone with keys it needs this token too ([auth.md](auth.md#removing-an-account))

### Setting the limits

**Limits for each key** on `/admin/tokens/limits` sets what one key can spend on each part of the router. Every key has the
same ones, and the router enforces them. `lib/ai/router-limits.ts` sends a `GET` or a `PUT` to `/admin/limits`, next to
the list of keys in `CLASSROOM_ROUTER_USAGE_URL`, so that address has to end in `/keys`.

- One list (`app/admin/tokens/limits-form.tsx`) has each limit's amount now, whether staff set it, the default and the box to
  change it. A new kind of limit is a row or a group there, not another section
- Staff see the old and new amounts before they save. Money and tokens go in one request, and the router takes all of it or nothing
- An empty box is the router's default, and 0 turns that part off for everyone. The router says how high each can go
- Only what changed is sent. `audit_logs` gets `router_limits.change_asked` before the router is asked, and if that can't be
  written, nothing is sent. Then `router_limits.changed` or `router_limits.change_refused` says what came of it. Without
  either, the answer was unclear, or the database stopped: look at the limits on the page
- The names that staff see are in `lib/ai/limit-names.ts`. A limit that the router has and this list doesn't isn't shown
- Without `CLASSROOM_ROUTER_LIMITS_TOKEN`, or without an answer, the list has no boxes and says why. The amounts then come from
  the list of keys (`budgets`), when that's there

- With a router that has the accounts below, **Save limits** asks first what the limits would do (`?check=1`). An older
  router would save such a request, so it's never asked: `routerCanCheck` in `lib/ai/router-answer.ts` looks for the
  accounts or the limit `claude_month` before
- **Change**, **Limits** next to a key sets limits for that one, with a `PUT` to `<CLASSROOM_ROUTER_USAGE_URL>/<id>/limits`. The audit log gets
  `router_key.limits_change_asked`, and then `router_key.limits_changed` or `router_key.limits_change_refused`

### The voices of apps

The second half of `/admin/tokens/limits` sets which ElevenLabs voices apps can speak with, and the default. Only Admins open it (`router.voices`).
`lib/ai/router-voices.ts` asks the router with `CLASSROOM_ROUTER_VOICES_TOKEN`, next to the list of keys.

- `GET /admin/voices` is the list now, and the router's own list. `GET /admin/voices/account` is what our ElevenLabs account has to pick from
- `PUT /admin/voices` sends the whole list, or `null` for the router's own. We compare it with what the page showed first, so nobody undoes someone else's change
- The audit log gets `router_voices.change_asked` before the router is asked, and then `router_voices.changed` or `router_voices.change_refused`
- **What comes from ElevenLabs isn't trusted:** names are plain text without hidden characters, and a sample only has to be an `https` address, which a player loads when someone presses **Listen**
- A typed id isn't checked by anyone. The page says so
- Without the token, or on a router without voices, the page says that it isn't set up

### The model backends

`/admin/tokens/backends` has the router's model backends: its accounts at Anthropic, Workers AI and ElevenLabs. The router
counts what each one spent, holds the limits, and compares them with what all keys together could spend. The platform
has no copy of any of it, and never an Anthropic key. The names, limits and amounts are only in the router.

`lib/ai/router-backends.ts` sends a `GET` or a `PUT` to `/admin/backends`, next to the list of keys, with
`CLASSROOM_ROUTER_BACKENDS_TOKEN`. Without it, or on a router that doesn't have the address (a 401, 403 or 404), the page
says that it isn't set up, and everything else works as before.

- **Before saving,** the page shows what the router says about the change: it fits, look out, or it can't be done. A change that
  takes all keys together over an account gets a 409 (`over_backend_limit`) from the router, and nobody can get past it. A lower
  limit of the account itself is always saved, with a warning. The same holds for a limit for every key or one key, for **Create key** and
  for resuming a key (`lib/ai/router-change.ts`)
- **What uses which backend:** coding (`claude_code`), the fellows' app keys (`claude`) and batches (`batch`). The platform's own key
  is one key among the others, so staff pick which one it is, and `platform_key` keeps its id. Then it can have an
  account of its own. With nothing picked it goes with the fellows' app keys.
  It has to be a key that nobody has. Nobody can pause it, turn it off or link it to someone until staff pick another one
  (`lib/ai/platform-key.ts`)
- **Several people at once:** `lib/ai/batch-backend.ts` moves the keys of the people that staff picked on `/admin/people` ([profiles.md](profiles.md#people-adminpeople)). It's one
  `PUT` with all keys, so they all fit or nobody moves. Who may do it is the same as for one key
- **Every account has one owner:** CTP, one person on staff, or one EPL partner. `ownerOf()` in `lib/ai/backends.ts` works it out from the router and
  `backend_owners`. The router knows only whether an account is CTP's: it has `partner` for every other one, also of someone on staff
- **An account that isn't CTP's** is only for the keys that are given to it. The router keeps it out of
  everything else, and so does `changeBackends`: before each change it asks the router how things are, and refuses one where the
  platform's own key or everyone would use such an account, also as the one to go on with
- **Who changes what:** Admins (`router.accounts`) change CTP's and the partners'. Only the owner changes one of someone on staff, also without that
  permission. An Admin sees it, can put keys on it, and can give it another owner. `mayChangeBackend()`, `mayAddKeys()` and `mayChangeOwner()` say so, and `changeBackends` and `setOwner` ask them on the server
- **Changing the owner** (`PUT /api/admin/backend-owners`) sends the router the new state first: the old owner's limit goes, and so does what it did when it was full. With a
  partner as the new owner, the keys of fellows and teams outside their cohorts go back to the usual accounts. The page shows all of it before it's saved. It's one row for each account, and it counts from that day
- **A full backend of someone on staff** stops, unless an Admin lets it go on with one of CTP's (`PUT /api/admin/staff-failover`, `lib/ai/staff-failover.ts`). CTP pays
  from there, so a maximum a month is needed. The router gets `owner`, `failover_allowed`, `failover` and `failover_max`. It can't tell staff from a partner, so the platform sends
  that only for an owner of the kind `STAFF`. The owner sees it, and `changeBackends` refuses a failover for any backend that isn't CTP's. It's turned off with a new owner, and
  before the owner leaves staff or their account closes. If the router doesn't confirm that, or isn't connected, they stay. A router that doesn't say `failover_allowed` can't do it, and the page says so
- **`backend_owners`** counts only while the person has the role that goes with its `kind` and an active account. The row goes, with an audit entry, when
  someone loses the role and when their account closes (`lib/ai/owner-rows.ts`). Then the account needs an owner: it keeps its keys, gets no new ones, and
  an Admin can only turn it off or give it an owner. Several rows for one account are from before there was one owner, and stay until staff pick one
- **`backend_keys`** has from when to when a key used an account, and which person or team had the key. The router says which key uses which account now.
  The dates are only here, so a change made in the router itself has none
- **An owner's pages** are their dashboard (`/me`), `/partner/limit` and `/partner/history`, and each loads only its part. The one for the limit has nobody's name. `lib/ai/partner-account.ts` decides what goes there, and `lib/ai/account-changes.ts` which changes from the audit log do: the account's limits, the names of the
  fellows and teams of their cohorts who use it ([cohorts.md](cohorts.md)), and from `backend_keys` the days on which they were added and removed. That and the past usage start when
  they became the owner (`backend_owners.created_at`). Never an email, a key, what one fellow
  spends or could spend, or anything from the audit log. A test holds the exact list of fields. Someone else's account is a
  404, the same as one that doesn't exist
- **How much of it is used** comes from `lib/ai/account-usage.ts`, with `CLASSROOM_ROUTER_USAGE_TOKEN` and the router's usage database.
  It's the total of everyone on the account, also when that's one fellow. This month is in dollars and in tokens, until now. A month that's over is in tokens
  in and out. Tokens in have what was read from the cache too. The platform asks the router for the total only, never by key or person. Without the
  usage database it says that the numbers aren't available. Nothing reads `backend_shares` anymore
- An owner can change one thing, their own limit (`/partner/limit`, which sends `PUT /api/partner/limit`). It's saved also when all keys together could use more, and
  then the page tells them to contact CTP. The backends page shows staff how far over it is
- **A fellow whose key uses a partner's account** is told so on their own dashboard (`components/ctp/partner-notice.tsx`), with
  the same rule as the partner's list. It says that the partner sees their name only when they do
- **Whoever owns an account may be able to read its prompts at the provider.** We don't show them here, but we can't promise that nobody reads them. So the
  dashboard, the team's card and Keys say so, next to each key on a backend of a partner or of someone on staff (`MAY_READ` in `lib/ai/backends.ts`),
  for everyone who has such a key. The router says where a key is. It goes on after the owner loses the role or leaves, until the key is on CTP's again
- The audit log has every change as `router_backend.…`, asked first and then what came of it. A new owner is there with the one before

### Backends that partners bring

An EPL partner connects an AI key of their own at `/partner/models`, and picks which of its models fellows can use.
[The record](adr/2026-12-29-partners-bring-their-own-ai-key.md) says why it works like this. Without `CLASSROOM_ROUTER_BROUGHT_TOKEN`, or on a router
that doesn't have it, those pages say that it isn't connected yet, and there's no form.

- **The key never comes here.** `POST /api/partner/backends/key` gets a ticket from the router, for one use and a few minutes. The browser sends the key with
  that ticket to the router itself. The platform keeps nothing about it, and shows its last four characters from the router. The router only takes it from the
  platform's own address, so that has to be in its settings
- **Endpoints:** Anthropic's format or OpenAI's. Anthropic, OpenAI and OpenRouter work right away. For any other address an Admin approves it first,
  because the fellows' prompts go there. Extra headers, values for the address and another header for the key are possible for those
- **An approval is for one setup:** the address, with the extra headers and values that go along. The router lists their names and never their values, and gives each setup a
  code. `approve` sends the host and that code, and a 409 means that it changed since. After another address, or an extra that's new, gone or different, the backend
  waits again and answers nobody. Another key alone changes nothing, and a change to Anthropic, OpenAI or OpenRouter needs no approval. The form says so before the partner saves (`asksAgain` in `lib/ai/brought.ts`)
- **A key** has at least 16 characters, and can't be in the address or in the name of an extra. While the router says `ready: false`, one of its own settings is missing, and there's no form
- **The list of models** is what the endpoint itself says it has (`can_offer`). The router reads it when a key is put in, so putting in the same key again
  gets the newest. A list can be cut short, so a partner can also type a model's name. Up to 50 can be offered
- **A fellow's key** (`lib/ai/brought-keys.ts`) is only for one of these backends, and only for models that are offered. A fellow can make one while they're on a team
  that the partner is linked to, in a cohort and a semester that aren't over. They have one that works for each backend, and make up to three a month. It has
  no part in their own limits or models. What a partner offers counts as given to those fellows
- **It stops** when they leave the team, when the partner isn't linked to it anymore, or when the backend is deleted (`lib/ai/end-partner-keys.ts`). When the router
  doesn't confirm that, `/admin/tokens/backends` has a button to try again. A drop or a finished cohort pauses it like any other key
- **A team's key** is for its hosted project, staging or production, and works like the team's other keys: any fellow on the team can make one or turn it off, and it
  stays when someone leaves. It stops when the partner isn't linked to the team anymore. For each of the two there can be two that work, so a team can change to a new one,
  and four new ones a month. Unlike CTP's, it has a last day: the end of the semester, or the middle of May. The router takes no key without one for these.
  While one is paused, there's no new one for that backend, also not for the other place
- **Limits are in tokens a month,** because we don't know the partner's prices. The partner and CTP each have their own, for everyone together and for each
  key on each model. The lower one holds
- **A partner sees** the names of the fellows and teams with a key and since when. They see the tokens that everyone used together,
  this month (from the router's list of backends) and in the months before (from its usage database), and never by fellow. Fellows read before they make a key that the partner sees
  that total, what it can show when only one or two people use it, and that the partner may be able to read their prompts
- **Admins** (`router.accounts`) have the second half of `/admin/tokens/backends`: approve an address, turn a backend on or off, set CTP's limits, and take a model away. They can't put in
  a key. They can delete a backend only when it's off, its owner isn't an EPL partner anymore, or its deletion didn't finish.
  While one is off, its owner can't delete it or put in any key. After CTP set limits for one of theirs, a new one gets no models until an Admin set its limits too. Removing the partner's account deletes theirs
- The audit log has every change as `partner_backend.…`, asked first and then what came of it. A ticket and a key are never in it
- **When one stops working** its owner sees it on all their pages, Admins on `/admin/tokens` and `/admin/tokens/backends`, and the fellows beside their keys. Nobody gets an
  email. It's about three things (`lib/ai/brought-trouble.ts`): the provider refuses the key, the limit for the month is reached, or CTP turned it off. The router only
  notices a refused key when someone uses it, and doesn't say when the provider has no credit left
- **Not there yet:** staff who bring a backend

### Setting the tokens of a request

**Tokens in one request**, in the same list on `/admin/tokens/limits`, sets how long a prompt and a reply can be, for every key. It uses the same address,
token and route as the money limits, with `tokens` in place of `limits`.

- The router refuses a longer prompt before it calls a model, with a 400, the code `context_length_exceeded` and
  "prompt is too long: 2345 tokens > 2000 maximum". A reply stops at its limit
- For `code` and `summarize` the count is an estimate, and the message ends in `(estimated)`
- **Change**, **Prompt limit** next to a key sends a `PUT` to `<CLASSROOM_ROUTER_USAGE_URL>/<id>/prompt-limit`. It can only be higher than
  the one for every key, and null takes it away. It's written down the same way, as `router_key.prompt_limit_change_asked`, and
  then `router_key.prompt_limit_changed` or `router_key.prompt_limit_change_refused`
- The list of keys has `prompt_tokens` for each key: the limit now, and its own one or null. The dashboard shows a fellow the limit
  of their own keys
- A router without token limits leaves `tokens` out, and then the list doesn't have them

### The practice router

`pnpm local` starts a router with no AI behind it, so you can work on the homework help, **Keys** and the admin pages with no
key and no cost. **You never need the live router to work on the platform.**

- **It's the default.** With no `CLASSROOM_ROUTER_` line in `.dev.vars`, there's nothing to set up. `pnpm homework:router` runs it alone, and prints its settings
- **It can do** what the admin pages ask: make, pause and turn off keys, set limits, and show usage and backends. All numbers are made up
- **A key you make starts with `sk-PRACTICE-not-a-real-key-`,** and only works here. Send it to `http://127.0.0.1:8790/v1/chat/completions` with a model it has, like
  `generate`, or to `/v1/messages` for a Claude Code key. You get a sample answer, and the use goes up. At a limit, paused or off, it's refused like a real one
- **Homework help** gets made-up replies in the right format. They know nothing about the problem
- **It remembers** its keys and limits in `.local/practice-router.json`, without what anyone wrote to it. When it can't save that file, it says so in the terminal and goes on. `pnpm local --fresh` starts it again too
- **Only your computer can reach it,** on port 8790 or a free one. It's in `scripts/homework`, so it isn't in what gets deployed

To see what happens when the AI has trouble, put `CLASSROOM_ROUTER_MODEL=busy` in `.dev.vars` (or `broken`, `rude` or `slow`). `CLASSROOM_ROUTER_KEY=off` is no AI at all.

When you add something the platform asks the router for, teach it to the practice router too: `scripts/homework/stand-in-router.mjs`.

It also takes partners' AI keys, with made-up lists of models. It asks no provider and only keeps the last four characters, but type a made-up key there. One with "wrong" in it is
refused, so you can see that too. One with "expired" in it is taken, and refused the first time someone uses it.

### Switching between the practice router and another one

A `CLASSROOM_ROUTER_` line in `.dev.vars` turns the practice router off, and nothing of yours is sent to it.

1. Use another clone of the repo for practice. Its database is its own, so practice keys don't end up in a list with real ones.
2. In that clone, leave the `CLASSROOM_ROUTER_` lines in `.dev.vars` empty, and run `pnpm local`. Only one runs at a time, so stop the other one first.
3. To go back, stop it and start the first clone. Its settings didn't change.

### Trying it with your own Anthropic key

Anthropic also answers in OpenAI's format, so you can leave the router out while you work on
your own computer. Put these in `.dev.vars`, with a key you made in the Claude Console,
then stop `pnpm local` and start it again:

```
CLASSROOM_ROUTER_URL=https://api.anthropic.com/v1
CLASSROOM_ROUTER_KEY=your key
CLASSROOM_ROUTER_MODEL=claude-haiku-5-5
```

In a GitHub Codespace, make three
[Codespaces secrets](https://github.com/settings/codespaces) with those names instead, and give them to this repository.
A key in `.dev.vars` wins, and then all three settings come from that file.

- It's for trying things out. Anthropic says that
  [this format](https://platform.claude.com/docs/en/api/openai-sdk) isn't meant for production.
- It takes `response_format` only as a strict JSON schema, which is what we send. A schema can use
  objects, lists, text, numbers, yes or no, and `enum`. Limits such as `maxItems` for a list or
  `minimum` for a number make it answer 400, so check those in code.
- It ignores `reasoning_effort`, so Haiku can think longer than it does through the router.
- What you type goes to Anthropic under your key, and you pay for it. Never commit the key.
