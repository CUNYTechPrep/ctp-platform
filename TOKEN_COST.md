# Token cost log

This covers the first build of the platform, on December 19 and 20, 2026. It isn't kept up to date.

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
| 14 | PR #1 revision: scaffold (CodeRabbit round 1) | Haiku | 60 | 98,439 | 2,519,244 | 15,232 | 0.0451 | 8.8447 |
| 15 | CodeRabbit config file (#2) | Haiku | 10 | 24,497 | 317,472 | 2,681 | 0.0076 | 8.8523 |
| 16 | PR #3 revision: design system (CodeRabbit + Copilot) | Haiku | 86 | 117,968 | 4,023,164 | 24,551 | 0.0673 | 8.9196 |
| 17 | PR #4 revision: shared schema | Haiku | 40 | 105,221 | 1,790,170 | 18,449 | 0.0403 | 8.9599 |
| 18 | PR #5 revision: sign-in and roles | Haiku | 114 | 194,025 | 7,938,613 | 75,727 | 0.1415 | 9.1014 |
| 19 | PR #7 revision: ADRs | Haiku | 56 | 128,398 | 3,151,615 | 17,676 | 0.0564 | 9.1578 |
| 20 | PR #8 revision: profiles | Haiku | 144 | 190,973 | 10,343,342 | 59,447 | 0.1570 | 9.3148 |
| 21 | PR #9 revision round 1: page-error gate, CI flake | Haiku | 114 | 167,149 | 7,366,960 | 44,897 | 0.1170 | 9.4318 |
| 22 | Storybook branch restack onto revised profiles and gate | Haiku | 90 | 156,920 | 5,255,475 | 32,606 | 0.0885 | 9.5203 |
| 23 | PR #9 revision round 2 | Haiku | 74 | 145,184 | 4,209,332 | 39,839 | 0.0802 | 9.6005 |
| 24 | PR #9 revision round 3 | Haiku | 102 | 176,417 | 6,496,299 | 61,632 | 0.1178 | 9.7183 |
| 25 | PR #13 revision: Storybook | Haiku | 76 | 139,044 | 4,377,623 | 29,002 | 0.0757 | 9.7940 |
| 26 | PR phase: stacking, rebases, CodeRabbit triage, briefs, reviews of every revision, independent re-runs, scheduling | Opus | 1,007 | 915,805 | 105,936,179 | 161,735 | 29.0050 | 38.7990 |

Rows 1–13 are the build. Rows 14–26 are the pull-request phase: each step went up as its own PR, CodeRabbit (and, on #3, Copilot) reviewed it, a Haiku subagent revised it, and Opus reviewed the revision, re-ran the checks and pushed. Row 26 is every Opus turn in that phase in one row, measured from the orchestrator transcript after row 13.

## Totals

| Actor | Input | Cache write | Cache read | Output | Cost (USD) | Share |
|---|---:|---:|---:|---:|---:|---:|
| Opus | 1,202 | 1,162,193 | 126,663,098 | 240,429 | 35.9570 | 93% |
| Haiku | 2,158 | 3,556,065 | 170,779,559 | 1,379,068 | 2.8420 | 7% |
| **Total** | | | | | **38.7990** | |

| Phase | Opus | Haiku | Total |
|---|---:|---:|---:|
| Build (rows 1–13) | 6.9520 | 1.8476 | 8.7996 |
| Pull requests (rows 14–26) | 29.0050 | 0.9944 | 29.9994 |

Haiku did all of the building and all of the revisions (20 subagent runs). Opus planned, briefed, reviewed, re-ran checks independently, managed the PR stack and wrote PLAN.md, CLAUDE.md, REVIEW.md and this file. Opus spend is dominated by cache reads of its own long conversation, re-read on every turn; the PR phase ran for many hours, waiting on CodeRabbit's one-review-per-hour limit, so that conversation grew far larger than in the build.

Not included: the Opus turns after row 26 (this commit and the PR for it), and any other Claude sessions used to relay messages to this one.
