# Coding with OpenCode

This repo is set up for [OpenCode](https://opencode.ai), a coding agent for the terminal. It uses your own CTP key for coding.

## Set it up

1. Install OpenCode 2. Version 1 has other settings and can't read ours.
   - Mac, Linux and WSL: `curl -fsSL https://opencode.ai/v2/install | bash`
   - Or with npm: `npm install -g @opencode/cli`
2. On **Keys** on your dashboard, make a key for **Coding** ([how](../content/docs/token-use.mdx#your-keys)). You see it once.
3. Copy the address of the classroom router too. It's under **How to use it**, below the key, and starts with `https://`. Or press **Copy both lines** there, and paste them in step 4. If you don't have that page open anymore, ask staff for it. It isn't in this repo, because the repo is public.
4. Put both in your shell's own settings file, like `~/.bashrc` or `~/.zshrc`, and never in a file of this repo:

   ```
   export CTP_CODING_URL="the address, from https:// to /v1"
   export CTP_CODING_KEY="your key"
   ```

5. Open a new terminal in the repo and start OpenCode with `opencode`.

When either one is missing, OpenCode still starts, and your first message fails. To use a model of your own, pick it with `/models`.

## What's in the repo

- `AGENTS.md`: what every coding agent has to know here, like the commands, the conventions and when a change is done
- `CLAUDE.md`: one line that gives Claude Code the same file. Change `AGENTS.md`. Only something for Claude Code alone goes below that line
- `opencode.json`: the model, and what OpenCode has to ask you first

OpenCode also reads a folder `.opencode/`, and runs the plugins in it. This repo has none. A PR that adds one, or changes any of these files, needs Ryan's approval. So look at the files of a branch from someone else before you start OpenCode in it.

## What it asks

- Every command, apart from `git status`, `git diff`, `git diff --staged`, `git log --oneline -20`, `pnpm typecheck` and `pnpm lint`. So it asks before it runs tests, installs, pushes, deploys or deletes
- Every search through the files. OpenCode can't leave a file out of a search, so look at where it wants to search: not in `.env` or `.dev.vars`
- Opening a web page
- Files outside the repo
- Changes to `package.json`, OpenCode's own settings (`opencode.json` and `.opencode/`), Git's own files, the settings of the linter, and the files with your secrets

It doesn't open `.env` or `.dev.vars`. A command or a search that you allow can still read them, so look at what it wants to do. Don't start it with `--auto`: then it doesn't ask. Sharing a conversation on the web is off.

## Limits

- Your key has a budget for each month, and a prompt can be too long. [Your token use](../content/docs/token-use.mdx) has both, with what to do
- `limit` in `opencode.json` has the limits of a usual key, so OpenCode shortens a long conversation in time. When staff change them for every key, change them there too

## Another model

For now a key for coding has one model, `code`. When the router has more, each one is one more line in `models` in `opencode.json`.
