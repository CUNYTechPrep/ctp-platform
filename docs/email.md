# Email to a person

Every feature emails people with one function. Sign-in links and invitations have their own ([auth.md](auth.md)). Why it works like this: [the record](adr/2026-12-27-one-email-function.md).

## Send one

```ts
import { emailPerson } from "@/lib/email/person";

await emailPerson(db, {
  userId: award.userId,
  subject: "You have a new badge",
  text: "Your mentor gave you a badge.\n\nIt's on your badges page.",
  path: "/me/badges",
});
```

- **You say who by their id.** You never see their address: it isn't in the answer or in a log.
- **`text` is plain text,** 5,000 characters at most. An empty line starts a new paragraph.
- **Put in nothing that someone else typed:** no name, title or message from a form. Anyone could then write to people in CTP's name. Say what happened in your own words, and link to the page.
- **No web addresses in the text,** also without `https://`, because mail apps turn them into links. Any word with a dot in the middle counts, except for files like `index.html`.
- **`path` is optional,** and it's a page of the platform from the list in `lib/page-link.ts`, with nothing after it. A new page of yours goes in that list once it exists. It becomes a button under the text.
- **Leave private things on the platform.** An inbox can be shared or forwarded. Say that there's feedback, and link to the page, which asks who's there.
- **Call it after your transaction, never inside one.** It has a transaction of its own to count, and an email can't be taken back.
- **It never throws.** You get `{ sent: true }`, or `{ sent: false, why }`:

| `why` | What it means |
| --- | --- |
| `off` | Email isn't set up here |
| `nobody` | There's no such person, or they left, were dropped or can't sign in now. It doesn't say which |
| `message` | The subject or the text is empty, too long, or has an email address, a web address or a key in it. Or the path isn't in the list |
| `too many` | They got 5 emails from features in 24 hours, or everyone together got 400 |
| `email` | The email service said no, or something went wrong. The log says more: `email.person.not_sent`, or `email.person.no_answer` when it went wrong before the email service |

`sent` means that the email service took it. It can still bounce.

A new call of `emailPerson()` needs Ryan's review for now ([protected-code.md](protected-code.md#wrappers)).

## On your own computer

Nothing goes out. Open `/api/dev/sent` to see what would have gone out in the last hour.

That's with `pnpm local`, or with `DEV_OUTBOX=1` from `.dev.vars.example`. Without both, it's like staging: an email really goes out where the email service is set up ([auth.md](auth.md#local-development)).

## Who gets one

- Someone with a role whose account is active. Not someone whose account was closed or suspended.
- Not a fellow who was dropped, unless they're here for something else too, like a TA or an alum. It's the same rule as for their profile.
- Not a made-up person: on staging, an address at `example.com` or `.example` gets nothing.

## The limits

- **5 for one person** in 24 hours, for all features together.
- **400 for everyone together,** so features can't use up the day's emails that sign-in links need. An email to all 200 people fits, and a loop that got away doesn't.
- Both count the `core.email.requested` event. An email that didn't work counts too.

They're in `lib/email/person.ts`. Workers Paid has 3,000 emails a month included, and 1,000 more cost $0.35.

## What Ryan does

Nothing new. It sends from the same address as the sign-in links, so it works where `EMAIL_FROM` is set ([auth.md](auth.md#cloudflare-email-service-magic-link-email)). Before the first email to everyone, see that the day's limit in Cloudflare is well over 400.
