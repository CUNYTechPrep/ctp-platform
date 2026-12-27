# Run the platform yourself

You get the whole platform with made-up people and made-up homework. Nothing has
to be installed but Node 22 (22.19 or newer) and pnpm 10.

## On your computer

The same on Windows, macOS and Linux:

```bash
pnpm install
pnpm local
```

Then open <http://localhost:8787/sign-in> and pick a made-up person:

| Person | Sees |
| --- | --- |
| Maya Okafor | The homework pages of a fellow in the Friday section |
| Priya Nair, Jonah Weiss | The Friday section as its TAs, and the Tuesday section to read |
| Daniel Park | The Tuesday section as its TA, and the Friday section to read |
| Ines Duarte | What a part-time instructor sees: both sections, publishing, badges and teams |
| Carlos Benitez | Everything an instructor and CTP staff can see |
| Tomas Reyes | The teams and the Claude account of an EPL partner |

To see it as someone else, sign out and pick another one. Ctrl+C stops it, or
`pnpm local --stop` in any terminal. What you did is there the next time.
`pnpm local --fresh` starts again with a new database, which also brings in new
sample homework and class dates around today.

Only one runs on a computer at a time, so another clone has to stop first. No mail
goes out, and the sign-in link by email is off.

`pnpm local`:

1. Writes `.env` and `.dev.vars` if they're missing, with a secret made for you.
   It never changes a value you put there.
2. Starts the Postgres that comes with the platform, on port 15432. Its data is in
   `.local/`, and only your computer can reach it.
3. Updates the database, adds the made-up people if it's new, and builds the
   platform if the code changed.
4. Starts the practice router on port 8790, unless `.dev.vars` names another one.
5. Starts the platform on port 8787.

It uses its own database even when `.env` names another one. To work with a
Postgres you installed yourself, follow [data-model.md](data-model.md) instead.

## On your phone, with a GitHub Codespace

A Codespace is a computer at GitHub that runs the platform for you. It uses your
GitHub account's Codespaces hours.

1. On GitHub, open the branch you want to see. Tap **Code**, **Codespaces**, then
   **Create codespace**.
2. The first start installs and builds everything. The terminal shows the address when
   the platform is ready.
3. Tap that address. It opens for you alone, because GitHub asks for your account.

The platform runs in the background there. To stop it or start it again, type
`pnpm local --stop` and then `pnpm local` in a new terminal.

Leave the port private. Anyone who can open a public one can sign in as a made-up
person and use your key for Haiku, if you gave it one. Stop the Codespace when you're done, on
<https://github.com/codespaces>.

**Run** and **Run tests** probably don't work in a Codespace. A fellow's code runs in a frame with no
sign-in, and GitHub lets nothing without a sign-in load from a private port.

## AI and router keys

`pnpm local` also starts a practice router. Hints, the interviewer, **Keys** and the admin pages work with
it, and no real AI is asked. A key you make there starts with `sk-PRACTICE-not-a-real-key-`. You never need
CTP's live router to work on the platform. [ai.md](ai.md#the-practice-router) says what it can do, how to use another
router, and how to try hints with your own key from Anthropic.
