# Token cost log

Prices (Anthropic API list rates, per million tokens):

| Model | Input | Output | Notes |
|---|---|---|---|
| Opus 5.5 (planner/reviewer) | $4.00 | $20.00 | cache reads $0.20 |
| Haiku 5.5 (builders) | $0.10 | $0.50 | prompts ≤ 100K tokens; $0.50 / $2.50 above that |

How the numbers are gathered:
- **Haiku rows**: total tokens as reported by the subagent harness for each run. The harness reports a single total, not an input/output split, so the split is estimated at 92% input / 8% output (typical for tool-heavy coding agents, where each turn re-reads the context). All Haiku input is priced at the ≤100K rate.
- **Opus rows**: estimated from the size of the orchestrating conversation. Each Opus turn re-reads the conversation (mostly from cache), so input is the sum of context sizes across turns in that phase, priced at the cache-read rate for the cached share (assumed 90%) and full input rate for the rest.
- These are estimates for comparing planner vs builder spend, not a billing statement.

| # | Phase | Actor | Input tokens | Output tokens | Est. cost (USD) | Running total (USD) |
|---|---|---|---:|---:|---:|---:|
