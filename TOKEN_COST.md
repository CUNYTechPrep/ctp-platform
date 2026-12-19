# Token cost log

Prices (Anthropic API list rates, USD per million tokens):

| Model | Input | Cache write | Cache read | Output |
|---|---:|---:|---:|---:|
| Opus 5.5 (planner / reviewer) | 4.00 | 5.00 | 0.20 | 20.00 |
| Haiku 5.5 (builders) | 0.10 | 0.125 | 0.01 | 0.50 |

How the numbers are gathered:
- **Exact token counts.** Every row is summed from the `usage` block of each API response in the session transcripts (the Opus orchestrator's transcript and each Haiku subagent's own transcript), de-duplicated by message id. "Input" is uncached input; most input is served from the prompt cache, so it is split into cache write and cache read.
- **Opus rows** are deltas of the orchestrator's cumulative usage between checkpoints, so planning, reviewing and briefing are all counted.
- **Cost** uses the list prices above. Opus 5.5 input, output and cache-read prices are published; its cache-write price is taken as 1.25× input. Haiku 5.5 cache prices are not in the reference I had, so they are assumed at the standard multipliers (write 1.25×, read 0.1× input). All Haiku prompts stayed under 100K tokens, so the ≤100K rate applies.
- Subscription or plan billing may differ; this is a like-for-like comparison of planner vs builder spend.

| # | Phase | Actor | Input | Cache write | Cache read | Output | Cost (USD) | Running total (USD) |
|---|---|---|---:|---:|---:|---:|---:|---:|
| 1 | Planning, research, step 1 brief, step 1 review, step 2 brief | Opus | 36 | 99,988 | 2,424,726 | 16,009 | 1.3052 | 1.3052 |
| 2 | Step 1 build: scaffold | Haiku | 60 | 80,792 | 3,155,416 | 29,321 | 0.0563 | 1.3615 |
| 3 | Step 2 build: design system | Haiku | 156 | 203,039 | 10,392,411 | 85,812 | 0.1722 | 1.5337 |
| 4 | Step 3 build: shared schema | Haiku | 212 | 345,612 | 16,288,665 | 87,849 | 0.2500 | 1.7837 |
| 5 | Step 4 build: auth and roles | Haiku | 182 | 356,798 | 19,783,733 | 220,104 | 0.3525 | 2.1362 |
| 6 | Reviews of steps 2–3, briefs for steps 3–4, process changes, CLAUDE.md | Opus | 82 | 71,326 | 7,084,146 | 26,735 | 2.3085 | 4.4447 |
| 7 | ADR step: decision records | Haiku | 54 | 77,708 | 2,846,253 | 23,913 | 0.0501 | 4.4948 |
| 8 | Step 5 build: profiles, directory, admin, avatars | Haiku | 164 | 308,322 | 19,445,925 | 193,337 | 0.3297 | 4.8245 |
| 9 | Step 4 review, ADR brief and review, step 5 brief | Opus | 29 | 35,036 | 3,992,948 | 15,354 | 1.2810 | 6.1055 |
| 10 | Step 6 build: page-error gate and CI | Haiku | 150 | 238,938 | 15,340,448 | 151,543 | 0.2591 | 6.3646 |
| 11 | Step 5 review, step 6 brief, notes move, independent gate + self-test runs | Opus | 26 | 20,636 | 3,635,793 | 8,975 | 1.0099 | 7.3745 |
| 12 | Step 7 build: Storybook and Vitest | Haiku | 214 | 300,621 | 25,737,399 | 165,450 | 0.3777 | 7.7522 |
| 13 | Step 6 review, step 7 brief, step 7 verification and review, final REVIEW.md | Opus | 22 | 19,402 | 3,589,306 | 11,621 | 1.0474 | 8.7996 |

## Totals

| Actor | Input | Cache write | Cache read | Output | Cost (USD) | Share |
|---|---:|---:|---:|---:|---:|---:|
| Opus | 195 | 246,388 | 20,726,919 | 78,694 | 6.9520 | 79% |
| Haiku | 1,192 | 1,911,830 | 112,990,250 | 957,329 | 1.8476 | 21% |
| **Total** | | | | | **8.7996** | |

Haiku did all of the building (8 subagent runs: steps 1–7 plus the ADR step). Opus planned, briefed, reviewed, re-ran checks independently and wrote PLAN.md, CLAUDE.md, REVIEW.md and this file. Opus spend is dominated by cache reads of its own growing conversation, re-read on every turn.

Not included: the Opus turns after the last row (committing these files and the final summary), a few cents at most.
