# Privacy

- Every promise we make about people's data is on this page, with a link to the doc that has the details.
- Fellows read most of these on the [help pages](help-pages.md), so they're our word. A change that would break one changes this page and
  the help pages first, in the same PR ([why](adr/2026-12-27-one-list-of-privacy-promises.md)).
- "CTP doesn't keep it" isn't "it goes nowhere". Where something travels, it says so here.

## What people type to Claude

This is for fellows, and for TAs and instructors who try the chats themselves.

- **The words of a homework chat stay in their browser.** That's the interviewer and the chat that draws. We keep that there was a message,
  when, and what it cost in tokens, so nobody at CTP can read a chat. The chat file they download is made in the browser too
  ([homework.md](homework.md#the-pages), and what fellows read: [interview problems](../content/docs/interview-problems.mdx),
  [drawings](../content/docs/drawings.mdx))
- **A chat does travel.** With each message, the browser sends the chat so far. It goes through our server and the classroom router to
  Claude, together with their work on that problem. The page says that before they send anything ([ai.md](ai.md#the-classroom-router))
- **Hints are saved.** They're part of the homework, also the ones from the interviewer, so they show in every browser. The fellow sees
  them, and staff see how many ([homework.md](homework.md#who-sees-what))
- **Claude never gets their account.** No name, email or login from us. What they typed goes the way they wrote it, so a name they type goes
  along ([ai.md](ai.md#the-classroom-router))
- **They see a log from their coding agent before it goes to Claude,** and can cut it. We hide the keys, passwords and email addresses we
  recognize, and say that we can't recognize them all. We don't save the log or the suggestions. The cleaned copy is in their browser, for
  30 days ([homework.md](homework.md#the-pages), [self-advocacy](../content/docs/self-advocacy.mdx))
- **When someone writes to the interviewer that they may be in danger,** the page shows where to get help. We don't save that message, their
  browser doesn't either, and we tell nobody. It can have gone to Claude by then. The page says that the chat tells no one, and asks them to
  tell someone they trust ([homework.md](homework.md#the-pages))
- **Voice is numbers only.** How long it was and what it cost, never the audio or the words ([ai.md](ai.md#what-it-used))

What a browser keeps goes by account, so the page doesn't show it to the next person who signs in. It's still on that computer until someone
clears it, and the help pages say that too. [Homework that isn't saved yet](../content/docs/homework.mdx#saving) is kept there as well, for up to
30 days.

## Who sees a fellow's work

- **Homework,** drafts included, is for the fellow and the TAs and instructors of their track. The staff of the track also read the weekly
  entries that were turned in. Another fellow never sees any of it, also not as a developer ([homework.md](homework.md#who-sees-what))
- **Why someone asked to be excused** is for them, their own TA and their instructors. It never goes to Claude, a log, an export or an
  analytics view, and it's deleted when the work is turned in ([homework.md](homework.md#the-pages),
  [being excused](../content/docs/being-excused.mdx))
- **A note on an answer that's picked for class** is for that fellow, their TA and their instructors ([homework.md](homework.md#the-pages))
- **What they used of Claude's help** is for them, the staff of their track and Admins. It's numbers, and never what they wrote
  ([permissions.md](permissions.md), [your token use](../content/docs/token-use.mdx))

## Who sees a profile

This one is for everyone with an account.

- **They pick who sees it:** everyone, whoever is signed in, or only them and CTP staff. A new one is for whoever is signed in. A profile
  someone can't open looks the same as one that doesn't exist ([profiles.md](profiles.md#visibility),
  [your profile](../content/docs/your-account.mdx))
- **The dashboard is theirs alone.** Anything new that's private goes there, and never on the profile
  ([profiles.md](profiles.md#dashboard-me))
- **A new badge is hidden** until they show it. Staff see all of them ([profiles.md](profiles.md#badges))
- **We take the place, the time and the camera out of a picture** before we store it ([profiles.md](profiles.md#avatars))
- **We ask search engines and AI crawlers to leave every page out.** Asking is all we can do on a public page
  ([deploys.md](deploys.md#search-engines-and-ai-crawlers))
- **We don't keep a router key.** Whoever makes it sees it once ([ai.md](ai.md#keys-that-people-make-themselves))

## What EPL partners see

- **Of fellows whose key uses their Claude account:** the names of the ones in their own cohorts, and since when. How much is used only
  comes as a rounded total, and only when at least five fellows used it that month. Never an email, what one person spent, or anything they
  wrote. The fellow's dashboard says so ([ai.md](ai.md#the-model-backends),
  [your token use](../content/docs/token-use.mdx#when-a-partner-owns-the-backend))
- **Of a team they follow:** its project, its links and who's on it now. No homework, no AI use, no private profiles
  ([teams.md](teams.md#epl-partners-who-see-a-team))

## What developers and the data teams see

This protects everyone on the platform from the people who build it, us included.

- **Fellows build with made-up people.** Nobody's real data is copied to a dev or staging database
  ([data-teams.md](data-teams.md#the-dev-database-of-fake-people))
- **The platform data teams read masked views.** No names, emails or logins. A row for one person only says which groups they're in, and
  what people did comes as counts. No homework, no chats and no AI use at all
  ([data-teams.md](data-teams.md#masked-views-for-the-platform-data-teams))
- **Product events have only ids, counts, kinds, and yes or no** in their properties, and nothing that someone typed. We do keep who did it,
  like who signed in or opened a profile, and the data teams don't get that part ([events.md](events.md#no-personal-data-in-properties))
- **The TPM brief** gives Claude no names or logins, and nothing that people wrote in an issue or a comment, apart from titles. It never says
  who did what ([tpm-brief.md](tpm-brief.md#what-haiku-does))
- **Embeddings** are only for text that people wrote for that, and a resume only when they say yes. No page makes any yet
  ([ai.md](ai.md#rules-for-what-goes-in))

## What stays

- **When staff remove an account,** its profile, picture and badges are deleted. The name, email, GitHub login, homework, hints and token
  use stay, only for staff who may open removed accounts ([auth.md](auth.md#removing-an-account),
  [when you leave](../content/docs/your-account.mdx#when-you-leave))
- **The audit log** has who changed what. It never has homework, a chat, a key, the note on an answer or why someone asked to be excused
  ([data-model.md](data-model.md#who-reads-what), [audit log](../content/docs/audit-log.mdx#what-to-know))

## When you change something

Does it save, show, log, export or send something about a person that it didn't before? Then look here first.

1. **It fits:** nothing to do. New tables and fields still need [their mark](protected-code.md#marks-in-the-schema).
2. **It would break a promise:** ask Ryan before you build it. Then change this page and every help page that says it in the first commit,
   and the code after. Say it at the top of the PR.
3. **It's a new promise,** also one sentence on a help page: add it here, with the doc that has the details.

Did you find code that doesn't keep one of these? Don't change the page to match, and don't open a public issue. Tell Ryan.
