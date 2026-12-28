# Slack

The platform can post to a team's Slack channel. That's all the bot does: it reads nothing, writes to no person, and can't tag everyone.

## Post something

```ts
import { postToSlack } from "@/lib/slack/post";

await postToSlack("events", { text: "The new cohort has 40 fellows now.", path: "/admin/cohorts" });
```

- **The first part is your team:** `admin`, `showcase`, `partners`, `events` or `matching`. It goes to that team's channel. You never see a channel's id or the token.
- **`text` is plain text,** 2,000 characters at most. Bold, tags and emoji codes show up as you typed them.
- **`path` is optional,** and it's a page of the platform from the list in `lib/page-link.ts`, with nothing after it. A new page of yours goes in that list once it exists. It becomes a link under the text.
- **Everyone in the channel reads it.** So no names, no email addresses, and nothing a fellow wrote or turned in. Say how many, or link to the page, which asks who's there.
- **It never throws.** You get `{ posted: true }`, or `{ posted: false, why }`:

| `why` | What it means |
| --- | --- |
| `off` | Slack isn't set up here, or your team has no channel yet |
| `message` | The text is empty, too long, or has an email address, a link or a key in it. Or the path isn't in the list |
| `too many` | Your team posted 30 times this hour |
| `slack` | Slack said no, or didn't answer in 3 seconds. The log says more: `slack.post.refused` |

A new call of `postToSlack()` needs Ryan's review for now ([protected-code.md](protected-code.md#wrappers)).

## On your own computer

Nothing goes to Slack, also when there's a token. Open `/api/dev/sent` to see what would have gone out in the last hour.

That's with `pnpm local`, or with `DEV_OUTBOX=1` from `.dev.vars.example`. Without both, it's like staging: a post really goes out where there's a token.

## What keeps it small

- The token has one permission, `chat:write`. With it, the bot can't read messages, and can only post where someone invited it.
- Slack lets such a token write to a person. So the code only takes ids of channels, and those come from a setting, not from a call.
- The text goes out in a kind of block where Slack gives no character a meaning, so `<!channel>` and `@here` stay text.
- Slack doesn't open the links in a post to show a preview.

## What Ryan does

Nothing is posted until steps 1 to 6 are done. Start with staging and a test channel.

1. Go to [api.slack.com/apps](https://api.slack.com/apps) → **Create New App** → **From a manifest**. Pick the CTP workspace and paste this:

   ```yaml
   display_information:
     name: CTP Platform
     description: Posts news from the CTP platform to its teams.
   features:
     bot_user:
       display_name: CTP Platform
   oauth_config:
     scopes:
       bot:
         - chat:write
   settings:
     org_deploy_enabled: false
     socket_mode_enabled: false
     token_rotation_enabled: false
   ```

2. Before you press **Create**, see that `chat:write` is the only permission. Don't add `chat:write.public`, because then it could post in every public channel.
3. **Install to Workspace**. Then copy the **Bot User OAuth Token** under **OAuth & Permissions**. It starts with `xoxb-`.
4. In Slack, open each team's channel and type `/invite @CTP Platform`.
5. Get each channel's id: open the channel's details, and it's at the bottom. It starts with `C`.
6. Set both on the Worker. Each command asks for the value, so it doesn't end up in your terminal's history:

   ```bash
   pnpm exec wrangler secret put SLACK_BOT_TOKEN --env staging
   pnpm exec wrangler secret put SLACK_CHANNELS --env staging     # events=C0123456789, admin=C0987654321
   ```

   For staging, use the id of a test channel for each team. Do the same with `--env production` once a post on staging looks right.

**To stop it:** `pnpm exec wrangler secret delete SLACK_BOT_TOKEN --env production`. **If the token leaks,** open the app at Slack → **OAuth & Permissions** → **Revoke All OAuth Tokens**, install it again, and set the new one.
