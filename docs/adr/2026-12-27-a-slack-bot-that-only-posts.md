# A Slack bot that only posts

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

Teams want their features to tell a Slack channel about news. Ryan owns the bot, because its token can write in CTP's workspace, and decided that it posts and reads nothing.

## Decision

One Slack app with one permission, `chat:write`, and one function, `postToSlack()` in `lib/slack/post.ts`. A call names a team, and the channel comes from a setting. It has a limit per team and never breaks a request.

## Consequences

- A team can post without a token or a channel's id, and can't write to a person or to another channel by its id.
- The bot can't answer, react or open a dialog. Slack's requests to us would need a route of their own, and a new decision.
- A post that doesn't work is logged and not tried again.
- The TPM brief keeps its own webhook. It runs on GitHub, and doesn't have the Worker's settings.

## Alternatives considered

- **An incoming webhook for each channel.** Even less can go wrong with one, but it's a secret per channel, and each one is made by hand.
- **`chat:write.public`.** No invitation needed, and then it could post in every public channel.
- **Slack's SDK.** A package for one request.
