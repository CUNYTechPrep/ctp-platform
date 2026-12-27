# When someone leaves

**TL;DR**

- Press the right button on the platform. **Drop** pauses a fellow's router keys. **Remove** turns keys off for good and ends sign-in.
- Then do the rest by hand, the same day. The platform knows nothing about GitHub, Neon, Cloudflare, Slack or Drive.
- This repo is public. Keep a list with somebody's name on it out of issues and PRs.

## 1. On the platform

| Who | Press | Then, by hand |
| --- | --- | --- |
| A fellow who stops | **Drop**, in each cohort of theirs that's still going ([what it does](cohorts.md#dropping-a-fellow)) | Nothing. They can still sign in, on purpose |
| A TA or an instructor | **Remove**, on `/admin/people` ([what goes](auth.md#removing-an-account)) | Keeping the account? Take the track away under **Teaching** instead, and turn their keys off on `/admin/tokens/keys`. **Teaching** doesn't stop keys |
| Staff | **Remove**, or take away the tick at Staff if they stay something else ([what goes](permissions.md#taking-someone-off-staff)) | Give [their model backends](../content/docs/model-accounts.mdx) an owner, or turn those off. Invite again whoever was waiting on their invitation |
| An EPL partner | **Remove** | The same for their backend. Until then, the keys on it go on using it |
| Invited, never signed in | **Revoke**, on `/admin/invitations/sent`, for each pending one. There can be one for their email and one for their GitHub login | Nothing |

- A fellow who's also a TA or on staff: take that away first, then drop them. The other way around, the drop leaves their keys on.
- Removing a TA, an instructor or staff [takes an Admin](permissions.md).
- The reason you type stays in the audit log for good, so leave out anything private.
- [ ] Turn off any key of theirs on `/admin/tokens/keys` that isn't linked to them. The buttons don't find those.
- [ ] Did they sign in on staging? Do the same there.
- A team's key stays on ([why](teams.md#a-teams-key)). If they know it and shouldn't use it anymore, [swap it](../content/docs/cohorts.mdx#dropping-a-fellow).

## 2. Everywhere else

Everyone:

- [ ] **GitHub:** the organization's **People** page. Take them out under **Members**, or under **Outside collaborators** with **Remove from all repositories**. They keep what they cloned.
- [ ] **Their work:** somebody else gets their open issues, PRs and role this sprint.
- [ ] **Production numbers:** drop their database login ([how](data-teams.md#the-read-only-role)).
- [ ] **Slack, Drive and calendar invites.**
- [ ] **Repos outside our organization:** ask the partner or the team that owns them.

Staff, and anyone else who helped run the platform:

- [ ] **Who approves:** `CODEOWNERS`, the ruleset's [bypass list](protected-code.md#turn-it-on-ryan) and the reviewers of each [GitHub environment](deploys.md#github-environments).
- [ ] **Cloudflare tokens, before you remove them there:** a token from their own profile stops working when they go, and our deploys or [billing report](billing.md) with it. Replace it first. An account token works until somebody deletes it.
- [ ] **Accounts:** Cloudflare, Neon, Anthropic and ElevenLabs. Also revoke the API keys they made there.
- [ ] **Secrets they set or saw:** make new ones. [deploys.md](deploys.md#one-time-setup-ryan) says where each one goes.

## 3. Check

- [ ] They're under **Dropped** in the cohort, or under **Closed** on `/admin/people`.
- [ ] No key of theirs works on `/admin/tokens/keys`.
- [ ] They aren't on GitHub's **People** page anymore.
