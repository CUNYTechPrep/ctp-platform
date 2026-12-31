# Brainstorm

A page where a fellow works out a feature with an AI and turns it into a GitHub issue. Everyone has a chat of their own, and only their browser keeps it.
The record: [Brainstorm stays in the browser](adr/2026-12-29-brainstorm-stays-in-the-browser.md). What fellows read: [the help page](../content/docs/brainstorm.mdx).

## Turning it on

Both have to be on:

- **For a team:** its staff or instructors tick **It has Brainstorm** in the team's form (`teams.brainstorms`). It's off at first. A team with an EPL partner, or one that plans somewhere else, can't have it
- **For everyone:** the flag `brainstorm` at `/platform/flags`. Turning it off stops it for every team. It's [locked](experiments.md#locked-flags), so it starts off, and only staff who manage locked flags turn it on

While one is off, there's no button, and the page and the route answer 404.

## How it works

1. The messages and drafts live in the page, and the browser keeps them for next time. Each question brings the newest 20 messages along to `POST /api/me/brainstorm`
2. The titles of the drafts on the page go along, so the model doesn't write one again. The server adds the project, the team's North Star and the titles of issues, and asks the model through [the classroom router](ai.md#the-classroom-router)
3. The answer has one fixed form: a reply and drafts. `lib/brainstorm/ask.ts` checks every part and leaves out what doesn't fit
4. A draft opens GitHub's own form, filled in, or gets copied. Then it's an issue, and the whole team's chats start from it

| Path | What |
| --- | --- |
| `lib/brainstorm/service.ts` | Who may open it, the limit, and one question |
| `lib/brainstorm/ask.ts` | What the model gets, and the checks on what comes back |
| `lib/brainstorm/issues.ts` | Which issue titles a team may see here: open ones first, then the newest, up to 150 |
| `lib/brainstorm/draft.ts` | The advice on a draft, and the address of GitHub's form |
| `lib/brainstorm/alike.ts` | How alike two titles are, by their words |
| `lib/brainstorm/kept-chat.ts` | What the browser keeps, for whom, how much and how long |
| `app/me/team/brainstorm` | The page |

## Rules

- **Never save or log what's said.** Only the person's own browser has it, under `ctp-brainstorm:<account>:<team>`. Signing out asks, and then deletes it (`forgetChats`), and so does **Start over**. An answer that comes after that is dropped. After 30 days it's gone the next time anyone opens Brainstorm there. A message that sounds like trouble isn't kept
- **200,000 characters at most** (`MAX_CHAT`). The oldest messages go first, and the page says so. Drafts stay
- **Someone in trouble gets the help note,** and none of the answer (`BRAINSTORM_HELP_NOTE`). Words we know never go to the model (`soundsLikeTrouble`). For the rest the model has to say `in_trouble` in every answer
- **Never say that only they can see it.** The platform shows a chat to nobody else, but whoever owns the account of the model may be able to read what it got
- **On the server:** `brainstorm_asks` has the team, the time and the tokens, for the limit and the costs. It doesn't have who asked
- **Read-only on GitHub.** The platform opens GitHub's form with a draft in it, and never sends one
- **What people type is text to read,** for the model too, and so are issue titles. It has no tools, and it can name issues only by the short names we gave it. An unknown one is dropped
- **No names go along.** The model is asked not to write about people
- **20 drafts on the page** (`MAX_DRAFTS`). Past that a new one isn't added, and the page says so. A draft that's there never goes by itself
- **30 answers a day for a team** (`ASKS_A_DAY`), and each person's 150 tries with all AI help together
- **The other teams of the [same app](teams.md#connected-teams)** add their issue titles, when their repo is public or the same one. It stops when the sharing does. Teams that only help each other add nothing

Staff see what it used at `/admin/tokens`: in all totals, and by team and week.

## For the data teams: better matches

`pnpm brainstorm:score` scores how well a method finds issues that are the same and issues that wait for another one, on made-up issues in `examples/brainstorm`. The method that's
there goes by shared words. It's a baseline, and it's yours to beat.

1. Read `examples/brainstorm/issues.json`. `same` and `waits` are the right answers, also between teams
2. Write a method like `byWords` in `lib/brainstorm/score.ts`: it gets the issues, and gives back pairs. Then add it to `METHODS` in `scripts/brainstorm/score.ts`
3. Run `pnpm brainstorm:score`. It prints how many of its pairs are right (precision), how many right ones it found (recall), and the ones it missed

Ideas:

- **Embeddings.** `lib/ai/embeddings.ts` turns text into numbers, and `cosineSimilarity` compares two. That finds "sign in" and "log in", which share few words
- **Two steps.** Embeddings pick the ten nearest, and a model says which of those are really the same
- **What waits for what** is harder than what's alike. Try the words of what's done in one issue against the title of the other
- **Better examples.** Add made-up issues that fool the best method. Never copy a real team's
