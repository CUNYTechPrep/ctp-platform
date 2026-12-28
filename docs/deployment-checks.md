# Deployment checks

- One wrong line in `wrangler.jsonc` or a workflow can open the platform up, and it still builds. Three free tools look at every such change.
- **Conftest** runs our own rules. They're in [`policy/`](../policy), and the cybersecurity fellows keep them.
- **zizmor** and **Scorecard** know what goes wrong everywhere. There's nothing to write for those two.
- Found a real hole? Tell Ryan first. Never put it in an issue, a PR or a commit, because everyone can read those.

## What each one does

| | Looks at | Runs | Where the answer is |
| --- | --- | --- | --- |
| [Conftest](https://www.conftest.dev/) | `wrangler.jsonc` and the workflows, with our rules | Every push and PR | The check **Our rules (Conftest)** goes red, and its log says what to change |
| [zizmor](https://docs.zizmor.sh/) | The workflows, for known mistakes | Every push and PR | The repository's **Security** tab. A new one shows on the PR that brings it in |
| [Scorecard](https://scorecard.dev/) | The whole repository, against a list for open source projects | Every Monday, and when a workflow changes on `main` | The **Security** tab |

You need write access to see the Security tab. The logs only say that a tool ran, since anyone can open those. That's why the
workflows don't use zizmor's and Scorecard's own actions, because those print what they find. Keep it that way when you change them.

Scorecard can't see the rules on `main`, so skip what it says about branch protection. It doesn't publish our score.

## Run them on your own computer

```bash
pnpm check:policies     # our rules and their tests
uvx zizmor .            # or: brew install zizmor, then zizmor .
```

`check:policies` uses Conftest if you have it (`brew install conftest`, or [another way](https://www.conftest.dev/install/)), and Docker if you don't.
A Codespace has neither, so install Conftest there.

## How a rule works

Conftest reads a settings file as data, and gives it to our rules as `input`. The rules are in Rego, a small language for exactly this question: is
there anything in here that shouldn't be? This one is from [`policy/wrangler.rego`](../policy/wrangler.rego):

```rego
deny contains msg if {
	some place, settings in deployed
	not settings.preview_urls == false
	msg := sprintf("%s: set \"preview_urls\" to false. Otherwise each version of the Worker gets an address of its own.", [place])
}
```

Read it as: complain with `msg` if there's some environment where `preview_urls` isn't false. Each line has to hold, and Rego tries every environment
by itself, so there's no loop.

Notice the `not … == false`. A missing setting isn't `true`, so `settings.preview_urls == true` would let someone delete the line and still pass.

## Add a rule

Say we start to use D1, Cloudflare's database. Staging must never get production's.

1. **Look at what the rule will see:** `conftest parse wrangler.jsonc`
2. **Write the test first,** in `policy/wrangler_test.rego`. `after()` changes one thing in settings that are fine, and gives back the complaints:

   ```rego
   test_one_d1_database_for_both if {
   	found := wrangler.deny with input as json.patch(good, [
   		{"op": "add", "path": "/env/staging/d1_databases", "value": [{"binding": "DB", "database_id": "9"}]},
   		{"op": "add", "path": "/env/production/d1_databases", "value": [{"binding": "DB", "database_id": "9"}]},
   	])
   	count(found) == 1
   }
   ```

3. **Watch it fail:** `pnpm check:policies`
4. **Write the rule.** Here it's one line, because `storage` has a rule already: `"d1_databases": "database_id",`
5. **Run it again,** and then `conftest fmt policy` to line it up.
6. **Break the real file on purpose,** without committing it. Does the message tell you what to do? A person who never saw the rule has to be able to fix it.
7. **Open a PR.** Ryan reviews every change in `policy/`, like the rest of [how we build and check](protected-code.md).

A few things that help:

- **One complaint, one fix.** Say where it is and what to write there.
- **Also test what should pass.** A rule that complains about good settings gets switched off.
- **`main` has to pass.** If it doesn't, fix the setting first. When that setting is a hole, see the top of this page.
- **Leave known mistakes to zizmor.** A rule here is for something that's only true for us, like which job may go to production.
- **Rules for another kind of file** go in a new file with a package of its own, and need a line in `scripts/check-policies.mjs`.

## Each term

- Go through the Security tab. Fix each one, or dismiss it there and say why.
- Update the tools. Conftest's version is in `scripts/check-policies.mjs`, zizmor's in
  `.github/workflows/deployment-checks.yml` and Scorecard's in `.github/workflows/scorecard.yml`, each with the `sha256` that belongs to it:
  `docker buildx imagetools inspect <image>:<version>` shows it.
- Read [deploys.md](deploys.md) again, and ask of each sentence with "never" in it: would a check notice?
