# Brainstorm

A board where a team plans its sprint. They collect ideas, make cards of them, and say who does what in which week. An AI suggests, and the team decides.
The record: [Brainstorm is a board that the team shares](adr/2026-12-30-brainstorm-is-a-team-board.md). What fellows read: [the help page](../content/docs/brainstorm.mdx).

## Turning it on

Both have to be on:

- **For a team:** its staff or instructors tick **It has Brainstorm** in the team's form (`teams.brainstorms`). It's off at first. A team with an EPL partner, or one that plans somewhere else, can't have it
- **For everyone:** the flag `brainstorm` at `/platform/flags`. Turning it off closes every board, and what's on them stays. It's [locked](experiments.md#locked-flags), so it starts off, and only staff who manage locked flags turn it on

While one is off, there's no button, and the page and the route answer 404.

## How it works

1. The page shows the board of a sprint that isn't over or finished, at `/me/team/brainstorm?team=&sprint=`. Without a sprint it's the first one
2. Every change is one step: add, edit, move, link, close, undo, accept or skip. `PUT /api/me/brainstorm` takes it while it holds the team's lock, and gives back the whole board
3. Every page asks `GET` each four seconds whether the board or an issue changed, while someone looks at it
4. `POST` asks the AI, with an idea or about the board. What it suggests goes on the board's list. An idea isn't saved
5. After 20 seconds without a change, the page of whoever changed something asks the AI to look at the board, once for each version

| Path | What |
| --- | --- |
| `lib/brainstorm/board.ts` | The rules of the board: the steps, what GitHub has by now, what the page shows. No server code |
| `lib/brainstorm/facts.ts` | The issues of the team and of the teams of its app |
| `lib/brainstorm/service.ts` | Who may open it, one step, the limit, and one question |
| `lib/brainstorm/ask.ts` | What the model gets, and the checks on what comes back |
| `lib/brainstorm/draft.ts` | The advice on a new card, and the address of GitHub's form |
| `lib/brainstorm/alike.ts` | How alike two titles are, by their words |
| `app/me/team/brainstorm` | The page |

## Rules

- **GitHub comes first.** `sprint_boards` has new cards and what's different from GitHub. An issue is read fresh each time. Once GitHub has a change, the board lets go of it (`settle`). A new card goes when the team has an open issue with its title
- **Nobody writes over a teammate.** A card counts how often its words changed (`rev`). An edit of an older one is refused, and the form keeps what was typed
- **Warnings come from the plan's own rule** ([`clashes.ts`](../lib/team-plan/clashes.ts)), so the board and the plan never disagree
- **Only the team now.** Someone who left can't open it, and their cards go to **Nobody yet**. Staff have no page with it
- **It ends.** A board goes 30 days after its sprint's last class (`KEEP_DAYS`), the next time any team writes on theirs. It goes with its team too
- **Someone in trouble gets the help note,** and only they do (`BRAINSTORM_HELP_NOTE`). Words we know never go to the model or on the board (`soundsLikeTrouble`). For the rest the model has to say `in_trouble` in every answer, and then none of it is used
- **On the server:** `brainstorm_asks` has the team, the time and the tokens, for the limit and the costs. It doesn't have who asked. Nothing that's typed is logged
- **Read-only on GitHub.** The platform opens GitHub's form with a card in it, and never sends one
- **What people type is text to read,** for the model too, and so are issue titles. It has no tools, and it can name cards and issues only by the short names we gave it. An unknown one is dropped
- **Issues by others stay out of the question.** The model gets only issues that someone on a team of that repo opened. The team sees them all
- **No names go along,** and nothing about who a card is for. The model is asked not to write about people
- **40 new cards and 12 suggestions** at once (`MAX_DRAFTS`, `MAX_SUGGESTIONS`). What the team skipped doesn't come back
- **30 answers a day for a team** (`ASKS_A_DAY`), and each person's 150 tries with all AI help together. Looking by itself stops at the last 10 (`KEPT_FOR_ASKING`)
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
