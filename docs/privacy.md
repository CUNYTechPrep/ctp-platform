# Privacy

- Every promise we make about people's data is on this page, with a link to the doc that has the details.
- Fellows read most of these on the [help pages](help-pages.md), so they're our word. A change that would break one changes this page and
  the help pages first, in the same PR ([why](adr/2026-12-27-one-list-of-privacy-promises.md)).
- "CTP doesn't keep it" isn't "it goes nowhere". Where something travels, it says so here.

## What people type to Claude

This is for fellows, and for TAs and instructors who try the chats themselves.

- **The words of a homework chat stay in their browser.** That's the interviewer and the chat that draws. We don't save them, and no page
  here shows them to a TA, an instructor or staff. The one exception is a turn the fellow picks for their weekly entry: we save that turn with
  the entry, and whoever reads the entry reads it ([self-advocacy](../content/docs/self-advocacy.mdx#picking-turns-from-a-chat)). We do keep that there was a message, when, and what it cost in tokens. The chat file they
  download is made in the browser too ([homework.md](homework.md#the-pages), and what fellows read:
  [interview problems](../content/docs/interview-problems.mdx), [drawings](../content/docs/drawings.mdx))
- **A chat does travel.** With each message, the browser sends the chat so far. It goes through our server and the classroom router to
  Claude, together with their work on that problem and which tests pass on it. The page says that before they send anything. CTP owns the account it goes through, so
  CTP may be able to read it at the provider, and the help page says so ([ai.md](ai.md#the-classroom-router),
  [who reads the chat](../content/docs/interview-problems.mdx#who-reads-the-chat))
- **Hints are saved.** They're part of the homework, also the ones from the interviewer, so they show in every browser. The fellow sees
  them, and their TA doesn't. Staff see how many, and the platform shows them the hints only once the account is
  removed ([homework.md](homework.md#who-sees-what))
- **Claude never gets their account.** No name, email or login from us. What they typed goes the way they wrote it, so a name they type goes
  along ([ai.md](ai.md#the-classroom-router))
- **They see a log from their coding agent before it goes to Claude,** and can cut it. We hide the keys, passwords and email addresses we
  recognize, and say that we can't recognize them all. The same goes for a homework chat they ask about. We don't save the log, the chat or the suggestions. The cleaned copy of a log is in their browser, for
  30 days ([homework.md](homework.md#the-pages), [self-advocacy](../content/docs/self-advocacy.mdx))
- **When someone writes to the interviewer that they may be in danger,** the page shows where to get help. We don't save that message, their
  browser doesn't either, and we tell nobody. It can have gone to Claude by then. The page says that the chat tells no one, and asks them to
  tell someone they trust ([homework.md](homework.md#the-pages))
- **Work with a router key travels too,** like a coding agent or a team's project. It goes through the router to whoever runs that model.
  Whoever owns the account behind it may be able to read the prompts and the answers through their AI provider. When that isn't CTP, the
  platform says so next to the key ([ai.md](ai.md#the-model-backends),
  [your token use](../content/docs/token-use.mdx#when-someone-else-owns-the-backend))
- **The Planning board is shared by the whole team,** so we save it: the cards, who's meant to do them and in which week, and what the AI suggested. Everyone on the team now can read it, and staff have no page with it.
  An idea goes to the AI and isn't saved. Whoever runs the model gets the idea, the cards, the team's project, its North Star, how many are on the team and the titles of issues, and never who's meant to do something. Whoever owns that account may be able to read it there, like above.
  We keep how many tokens a team's answers used, and the checks of what someone wrote on a card, and not who asked, who wrote or what a check found. We delete a board 30 days after its sprint's last class: it goes the next time any team writes on theirs. A card in the Backlog isn't deleted with it when a later sprint's board took it over: it moves on to the next board that the team changes.
  Someone on the team can publish the board to the team's public repo. Then anyone can read those cards and who's assigned. The page says so and shows every word first. The audit log keeps who pressed it, when, and how many issues, and none of the words. The list of what goes out loses its words, titles and names once it's sent. One that nobody sends loses them when someone on the team looks at the next list, and all lists go together with the boards
  A team without the Planning board that [picks its work](brainstorm.md#picking-the-work-on-the-plan) on its plan has such a board too, with only the week, the size and who does an issue. None of that goes to an AI, and the rest is the same. A [new issue](brainstorm.md#a-new-issue-for-the-backlog) is on no board: we keep its words until it's on GitHub. When nobody sends it, they go with the team's next list, or else with the boards
  Only the person who wrote something that sounds like trouble sees where to get help. With words we know, nothing goes to the AI or on the board. The AI also reads each idea, and what someone wrote on a card, to look for trouble. An idea like that isn't saved. A card is saved before the AI reads it, and stays until someone on the team takes it off. The AI reads what a team wrote on cards 100 times a day. After that, only the words we know are caught until midnight, New York time ([brainstorm.md](brainstorm.md))
- **Voice isn't there yet.** What we'll keep is numbers: how long it was and what it cost, never the audio or the words
  ([ai.md](ai.md#what-it-used)). Before it goes live, this page says where the sound and the words travel

What a browser keeps goes by account, so the page doesn't show it to the next person who signs in. It's still on that computer until someone
clears it, and the help pages say that too. [Homework that isn't saved yet](../content/docs/homework.mdx#saving) is kept there as well, for
up to 30 days, and so are a [claim that they're changing to send again](../content/docs/self-advocacy.mdx#when-a-part-gets-not-yet) and a [project pitch and a vote](../content/docs/project-pitches.mdx) that aren't saved. A pitch and a vote only stay until rankings close, if that's earlier. What's past its time is deleted when someone next opens homework in that browser.

## Who sees a fellow's work

- **Homework,** drafts included, is for the fellow and the TAs and instructors of their track. The staff of the track also read the weekly
  entries that were turned in, with the chat turns the fellow picked for them. Another fellow never sees any of it, also not as a developer, apart from a project pitch, the kudos and whether they're done, below ([homework.md](homework.md#who-sees-what))
- **The tours of the platform and of a team** keep which stops a fellow did, with their other homework, and TAs and instructors of the track see whether it's done. What they type on the practice problem and to its interviewer never leaves their browser ([homework.md](homework.md#tours))
- **A project pitch** is for the fellows of the section its writer is in now, with the writer's name, and for the TAs and instructors of the track and the staff of the track who
  put teams together. The page says so above the boxes. Whether they'd use it for class credit is only for them, the instructors of their track and the staff of the track. When a pitch is withdrawn we delete its words, and when its writer is dropped or changes sections, that section doesn't see it anymore. An
  instructor can take a pitch off the list. Then only its writer, the TAs and instructors of the track and the staff of the track see it, and the writer's page says so.
  A team that was made for a pitch shows it to its fellows on their dashboard and on the team's page, with the same rule: only while they're in the writer's section and it's on the list. The words aren't copied to the team, apart from the title: a team from a draft is named after it, until staff change the name. If staff save the title as the team's project too, that's on the project's public page, and it stays when the pitch goes
  ([homework.md](homework.md#project-pitches-and-rankings), [pitching and ranking](../content/docs/project-pitches.mdx))
- **What someone ranked,** why, who they'd like on their team, what they want to work on and whether they need the project for a class are for them, the instructors
  of their track, and the staff of the track. TAs see that something was turned in, and not what. No other fellow, no partner and nobody else sees a ranking or a count of them. A new team shows what it was made for to its teammates, and never who ranked it. A draft of teams isn't kept anywhere until staff save it, and fellows see only the saved one. None of it
  goes to an AI model, a log, the audit log, an export or an analytics view ([homework.md](homework.md#project-pitches-and-rankings), [pitching and ranking](../content/docs/project-pitches.mdx))
- **Whether they're done with this week's homework** is for the people on their team too: done or not yet, and not that it was late or excused
  ([teams.md](teams.md#team-badges), [your team](../content/docs/your-team.mdx))
- **Notes of the standup in class** are for the people on their team, and for the TAs, instructors and staff of their track: what they did, what's next and what's in the way.
  They're on the fellow's advancement page too, and the fellow can write their own version. We keep both. Once an account is removed, its notes are gone, and nobody's name is under the ones it wrote for a teammate ([teams.md](teams.md#team-badges),
  [your team](../content/docs/your-team.mdx#standup-notes))
- **What a team writes for a sprint,** its plan and its retro, is for the same people as the standup notes, with the name of who wrote it. Only the goal is for other teams too, below. The pages ask to leave out why someone's
  away, and names in the retro. **A team's North Star,** one sentence about who their project helps, has the same readers, only on the sprint page, and we keep when it changed and not who changed it. Once an account is removed, its name is gone from the plans, the retros and the sprints it closed. The words stay with the team ([your team](../content/docs/your-team.mdx#your-teams-plan))
- **What TAs, instructors and staff write about a team** is only for the TAs, instructors and staff of that track: how worried they are, from 1 to 5, and why. They read it on their Team notes pages, and on the page
  where they decide about a fellow's level, next to what that fellow did. No fellow reads it on any page, in an email or in an export, and it isn't in an analytics view. Nothing sends it to an AI. Someone who is or was on a team never
  sees the notes about it, also when they teach. The audit log says that someone changed or deleted a note of theirs, and never what it said. We delete the notes 90 days after the cohort's last day: they go the next time anyone saves a note.
  Once an account is removed, its name is gone from the notes it wrote. The words stay until we delete the notes, so one can still name a fellow whose account was removed. Fellows read on their help page that these notes exist and who uses them ([your advancement](../content/docs/advancement.mdx#who-sees-what)).
  What someone types is kept in their own browser until they save it, and signing out clears it. After a week it never shows again, and it's deleted the next time they open a form for a note ([teams.md](teams.md#the-staffs-weekly-notes))
- **A team's sprint, for everyone who's on a team in the same semester and track:** the goal, who has which role, and the sprint's issues with who has each, when it's due and whether it's done. The TAs and instructors of the track open it there too, and both read all of it, with the standup notes, the retro and the points, like under Teams. Other teams never get the standup notes, the retro, points or sizes,
  who's away or sits out, what the team waits for, what's late, its North Star, its Backlog, a card that isn't published, or how someone's role badge is going. The issues of a private repo stay with the team, and a team with an EPL partner isn't there. Mentors, alumni, partners and whoever was dropped don't have the page ([teams.md](teams.md#any-teams-sprint), [your team](../content/docs/your-team.mdx#what-other-teams-see))
- **What their team plans, for the teams that build one app with it:** the names of its features, when they're due and whether they're done. When a bug, a chore or docs waits for another team's issue, or that issue waits for it, that team reads its title and when it's due too. Where a team has the Planning board, that team and the AI there get those teams' issue titles too. So does whoever adds an issue on the platform, to say what it waits for, and no AI. A team that has the same public repo sees the open issues there, which team has each, and who: people on teams that share a public repo see which issues the others have, by their GitHub username. Only someone on one of those teams now has a name there, from the account they signed in with, and anyone else is "someone else". We don't keep usernames with the issues, and the name is gone once the account is removed. When a team takes one from another team, that team and the staff of its track read which team it was and who has it now, until their next sprint starts. Apart from the issues of a sprint, above, teams that don't share a repo never read who does something. Other teams never read who opened an issue or who took it, and nothing of a private repo, unless those teams
  share it. The audit log keeps who pressed the button to add an issue on the platform or to take one, even if GitHub then said no. Only CTP staff can read that: staff of that team's track, staff of the track of the team it was taken from, cohort managers and Admins. When another team's feature waits for something in a private repo, that team reads that something is in the way, and not what. When it waits for an issue that isn't a feature, the title of that issue shows. The page that connects teams tells staff first ([teams.md](teams.md#connected-teams), [your team](../content/docs/your-team.mdx#the-timeline-of-your-app))
- **What waits for a review in their team's repo, for the teams that build one app with it or that it helps:** the project's name, a link to the repo, and the titles of the open pull requests, with whether each is a draft and whether it has a review.
  Never who opened or reviewed one. Of a private repo they never get the titles, unless those teams share it. They don't get the link either when the repo has the GitHub app.
  Without the app we don't know that it's private, so the link shows, and GitHub opens it only for people who may see it. We keep nothing about an EPL partner's repo, so there are none for its teams. It all stops when staff stop the sharing
  ([teams.md](teams.md#connected-teams), [your team](../content/docs/your-team.mdx#teams-that-yours-is-connected-with))
- **What they did on GitHub in a week** is next to their own entry, and only they see that list. It has the pull requests they opened, reviewed or commented on in their team's repo,
  and the ones they reviewed in the repo of a team that's connected with theirs, also a private one.
  Of a comment we keep which pull request it's on, whose account wrote it and when, and never what it says. Nobody counts them
- **The repo of a team with an EPL partner:** we keep nothing about it from GitHub. When a team gets its partner later, what we had goes as soon as staff save it
  ([github-app.md](github-app.md))
- **What's theirs on GitHub** is for the people on their team, and for the TAs, instructors and staff of their track: the issues they're assigned to in the team's repo, and how many pull requests they
  reviewed this sprint. Which issues they're assigned to is also for the people on teams that share a public repo with them, and the ones of a sprint are for every team, above. An open pull request that closes none of the sprint's issues has the name of whoever on the team opened it. Whoever may accept a part of their entry also sees whether they opened, reviewed or commented on the pull request they linked there. We also keep who opened each issue, as GitHub's number for the account and never a name, also when that's someone outside CTP. The Brainstorm board needs it: only issues from people on a team go to the AI, on GitHub or added on the platform. For the Platform badge we keep who opened a pull request, whether it's a draft, whether a review approved it, which pull request it reverts, and which issues it says it closes. We keep titles and never the text, a private repo's too,
  and it's deleted when the app leaves the repo ([github-app.md](github-app.md))
- **Whether homework came in on time** is for them, the TAs and instructors of their track, and the staff of the track. Staff get counts for each
  week, and never the work, its title or why someone was excused ([homework.md](homework.md#the-advancement-page), [your advancement](../content/docs/advancement.mdx))
- **Kudos reach the fellow who helped,** with the name of whoever wrote them, once the entry is turned in. Only when the writer picked that fellow from the list, under a
  line that says so. A name they typed, and kudos from before the page said this, stay with the staff, the TAs and the instructors
  ([homework.md](homework.md#the-advancement-page), [self-advocacy](../content/docs/self-advocacy.mdx#who-helped-you))
- **Feedback on a weekly entry** is for the fellow, the TAs of their section, the instructors and the staff of their track. It doesn't say who wrote it. The audit log does, without the note, and the help says so.
  Which level a part was accepted for is for the same people, the fellow included.
  We keep every answer to a part, with what the fellow had written there when someone read it, so they can look back at what changed. Those earlier words and answers are for the same people as the
  feedback, and for nobody else: a TA of another section reads only the entry as it is now. What a fellow changes and nobody answered isn't kept
  ([homework.md](homework.md#the-advancement-page))
- **A fellow's level** is for them, their instructors, the staff of their track and the TAs of their own section. Those TAs see it where they answer a weekly entry, because an accept is for the next level.
  Everyone else, a TA of another section too, sees it only when the fellow shows it ([profiles.md](profiles.md#badges), [your advancement](../content/docs/advancement.mdx#who-sees-what))
- **The note after a sprint** is for the fellow once it's sent, and for their instructors and the staff of their track. Before that it's only on the screen of whoever writes it
  ([homework.md](homework.md#the-advancement-page), [your advancement](../content/docs/advancement.mdx#the-note-after-each-sprint))
- **A reason to check in with a fellow,** like two entries in a row without anyone who helped, is only for their instructors. Their own TA sees that one too, and a sprint where nothing was accepted. We save it
  nowhere, and nobody is sorted by it. Fellows read that it exists, and for what ([homework.md](homework.md#the-advancement-page), [your advancement](../content/docs/advancement.mdx#who-sees-what))
- **Why someone asked to be excused** is for them, their own TA and their instructors. It never goes to Claude, a log, an export or an
  analytics view, and it's deleted when the work is turned in ([homework.md](homework.md#the-pages),
  [being excused](../content/docs/being-excused.mdx))
- **Whether they were in class** is for them, their own TA and the instructors of their track, once the class is confirmed. The staff of the track see how it counts for
  a level: here, late, excused or not, and whether the camera was off. Why someone was excused is only for the first three. It's never in the audit log, an export or an
  analytics view, and what a fellow wrote to ask is deleted with a yes, or once the class is confirmed and it doesn't count against them. After someone
  changes sections, it's the TA of the class they were in. The audit log has who was excused or not on every track, for the staff who can open that track's lines ([homework.md](homework.md#attendance), [class attendance](../content/docs/class-attendance.mdx))
- **What a meeting says about them** is kept as their mark: here or late, whether the camera counts as off, how much of the time it was on in percent, and whether they spoke. When they came, left or turned
  the camera off is only on the screen of whoever teaches the class, and gone when they close it. The percentage is for the fellow, once the class is confirmed, their own TA and the
  instructors of their track. For someone whose camera can be off there's none ([homework.md](homework.md#attendance), [class attendance](../content/docs/class-attendance.mdx))
- **Whether someone spoke up in class, or is excused from speaking,** is only for their own TA and the instructors of their track, to know who to call on. It counts for nothing, no reason is asked for, and
  it's not in the audit log ([homework.md](homework.md#attendance))
- **The syllabus and the class docs** are for the fellows, TAs, instructors and staff of the track. A draft is only for its instructors. The view for a screen in class has nothing about
  any one fellow, not even how many turned something in. A note for a section is read by that whole section, so it isn't the place to write about someone.
  The text of the web dev syllabus is in this public repo, so anyone can read it there, and nobody's name goes in it ([class-docs.md](class-docs.md))
- **A note on an answer that's picked for class** is for that fellow, their TA and their instructors ([homework.md](homework.md#the-pages))
- **What they used of Claude's help** is for them, the staff of their track and Admins. It's numbers, and never what they wrote
  ([permissions.md](permissions.md), [your token use](../content/docs/token-use.mdx))

## Who sees a profile

This one is for everyone with an account.

- **They pick who sees it:** everyone, whoever is signed in, or only them and CTP staff. A new one is for whoever is signed in. A
  fellow who was dropped counts as signed out here. A profile
  someone can't open looks the same as one that doesn't exist ([profiles.md](profiles.md#visibility),
  [your profile](../content/docs/your-account.mdx))
- **The dashboard is theirs alone.** Anything new that's private goes there, and never on the profile
  ([profiles.md](profiles.md#dashboard-me))
- **A new badge is hidden** until they show it. Staff see all of them ([profiles.md](profiles.md#badges))
- **What makes their sign-in codes is encrypted,** and backup codes are kept only as a hash. Nobody can look them up, staff included. Staff see that someone has an app
  connected, and an Admin can reset it ([auth.md](auth.md#the-code-after-an-email-link), [the code from your app](../content/docs/your-account.mdx#the-code-from-your-app))
- **We take the place, the time and the camera out of a picture** before we store it ([profiles.md](profiles.md#avatars))
- **A team's project has a public page.** It has only the people whose profile is Public, and never says that someone isn't on it
  ([teams.md](teams.md#the-public-page-of-a-project))
- **We ask search engines and AI crawlers to leave every page out.** Asking is all we can do on a public page
  ([deploys.md](deploys.md#search-engines-and-ai-crawlers))
- **We don't keep a router key.** Whoever makes it sees it once ([ai.md](ai.md#keys-that-people-make-themselves))

## What EPL partners see

- **Of fellows whose key uses their AI account:** the names of the ones in their own cohorts, and since when. They
  always see the total that everyone on it used, this month and in the months before, also when only one or two people use it. Then it can show
  roughly what each of them used, and fellows read that before they make a key for a partner's project. The platform never shows them an email, a split by person,
  or what someone wrote ([the record](adr/2026-12-29-partners-see-whole-total.md))
- **What we don't show, they may still be able to read.** Whoever owns the account may be able to read the prompts and the answers
  through their AI provider. That depends on the provider and on the account's settings, and we can't see those. An earlier owner may still have the earlier
  prompts. The same goes for a backend of someone on staff. The dashboard, the team's card and Keys say that they may be able to
  ([ai.md](ai.md#the-model-backends), [your token use](../content/docs/token-use.mdx#when-someone-else-owns-the-backend))
- **Of a team they follow:** its project, its links and who's on it now. A member's picture and profile are there only when their profile is open to members. We show them no homework, AI use or private profiles
  ([teams.md](teams.md#epl-partners-who-see-a-team))

## What developers and the data teams see

This protects everyone on the platform from the people who build it, us included.

- **Fellows build with made-up people.** Nobody's real data is copied to a dev or staging database
  ([data-teams.md](data-teams.md#the-dev-database-of-fake-people))
- **The platform data teams read masked views.** No names, emails or logins. A row for one person has their roles, cohort, track or organization,
  the day they joined, if they have GitHub and a confirmed email, and which version of an experiment they got. What people did comes as counts. No
  homework, no chats and no AI use at all ([data-teams.md](data-teams.md#masked-views-for-the-platform-data-teams))
- **Product events have only ids, counts, kinds, and yes or no** in their properties, and nothing that someone typed. We do keep who did it,
  like who signed in or opened a profile, and the data teams don't get that part. No page shows it either, except
  that staff see when someone accepted their invitation, which is their first sign-in ([events.md](events.md#no-personal-data-in-properties),
  [what they read about it](../content/docs/your-account.mdx#what-we-save-about-what-you-do))
- **The TPM brief** gives Claude no names or logins, and nothing that people wrote in an issue or a comment, apart from titles. It never
  says who did what ([tpm-brief.md](tpm-brief.md#what-haiku-does))
- **Embeddings** are only for text that people wrote for that, and a resume only when they say yes. No page makes any yet
  ([ai.md](ai.md#rules-for-what-goes-in))

## What stays

- **When staff remove an account,** its profile, picture, badges, attendance, authenticator app and the feedback on its weekly entries are deleted. Earlier words of an entry go with that feedback. The name, email, GitHub login, homework, hints and token
  use stay, and only staff who may open removed accounts can open them. Requests to be excused from homework stay without the reason. Flags on answers, team history, product
  events and the audit log stay too, so other staff can still come across the name in an entry they may read
  ([auth.md](auth.md#removing-an-account), [when you leave](../content/docs/your-account.mdx#when-you-leave))
- **The audit log** has who changed what. It never has homework, a chat, a key, the note on an answer or why someone asked to be excused
  ([data-model.md](data-model.md#who-reads-what), [audit log](../content/docs/audit-log.mdx#what-to-know))

## When you change something

Does it save, show, log, export or send something about a person that it didn't before? Then look here first.

1. **It fits:** nothing to do. New tables and fields still need [their mark](protected-code.md#marks-in-the-schema).
2. **It would break a promise:** ask Ryan before you build it. Then change this page and every help page that says it in the first commit,
   and the code after. Say it at the top of the PR.
3. **It's a new promise,** also one sentence on a help page: add it here, with the doc that has the details.

Did you find code that doesn't keep one of these? Don't change the page to match, and don't open a public issue. Tell Ryan.
