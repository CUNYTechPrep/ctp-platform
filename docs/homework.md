# Homework

Fellows open the week, do the problems in the page and turn them in. TAs see who
turned in what in their section. This page covers where homework comes from, who
can see it, and how to work on it locally.

## Where the problems are

- **The real ones** are in a private repo for each semester and, in production, in the database.
  This repo is public and fellows work in it, so no real problem, hint, solution
  or test goes in it. Not in a test, a story, a commit message or a PR.
- **Made-up ones** are in `examples/homework/`. `pnpm db:seed` loads and
  publishes them, so every page has something to show on your own computer
  and on staging. Read all of it, hints and solutions included.

Both are the same files and go through the same checks and the same import.
The reasons are in [Homework lives in the database, imported from a private repo, with made-up examples here](adr/2026-12-22-homework-imported-from-a-private-repo.md).

## The files

One folder for each problem. **Each semester has a repo of its own,** with a folder for each week and one small file at the top:

```
homework.json                  { "semester": "spring-2027" }
week-01/01-longest-name/       a problem
week-01/02-thirsty-plants/
```

The semester is its address on the platform, like `c13-fall`. `spring-2027` is C12's spring ([cohorts.md](cohorts.md#semesters)). Without `homework.json`, the
semester is the first folder: `spring-2027/week-01/01-longest-name/`. `examples/homework` does that, and a folder with more than one semester still works.
For a new semester, copy what you want to keep into a new repo and change `homework.json`. Nothing carries over by itself.

| File | What it is | Imported |
| --- | --- | --- |
| `problem.md` | What fellows read, with its settings between two `---` lines | yes |
| `starter.ts`, `starter.py` | The code they start from | yes, for code problems |
| `starter.zip` | The repo an Interview Prep Task starts from ([below](#starter-code)) | yes, only for the first part of a `REPO` item |
| `tests.json` | At least three test cases, the same for both languages | yes, for code problems |
| `data/plants.csv` | A [dataset](#data-science). `.csv`, `.tsv`, `.json` or `.txt` | yes, and fellows can download it |
| `map.json` | The app map: boxes and arrows, one marked `youAreHere` | yes, needed for code problems |
| `staff/hints.md` | Four hints, each with a note and the hint itself, and the words a hint may never use | yes, to the staff-only tables |
| `staff/facts.md` | What the interviewer can share, what it hands back, and how it closes | yes, when `interviewer` is `true` |
| `staff/solution.ts`, `staff/solution.py` | A finished version, only for code problems. The command runs the tests against it | yes, to a staff-only table |
| `staff/solution.md` | How it can be solved and what to look for, in markdown. For any kind, and it may be left out | yes, to the same table |

Settings in `problem.md`: `title`, `week`, `position`, `kind` (`CODE`, `WRITING`,
`TICK`, `ENTRY`, `REPO`, `QUESTIONS`, `PITCH` or `TOUR`). The rest are optional: `hints` (`true` unless you write `false`),
`interviewer` (`false` unless you write `true`), `diagrams` (`false`, `tables` for tables only, or `true` for every piece), `sheet`, the column heading in the backup sheet, `section`,
when only one section has it, `track` and `packages`, for [data science](#data-science), and `interviewPrep` and `opensAfter`, for [Interview Prep Tasks](#interview-prep-tasks), and `startsFrom`, for [project pitches](#project-pitches-and-rankings), and `tour`, which a [tour](#tours) needs and nothing else has. [Question sets](#question-sets) also have `quiz`.

A hint is 70 words at most, asks a question, has no code block and uses nothing
from its `neverSay` list (`lib/homework/hint-rules.ts`). "hash map" on the list
covers "hashmap" and "hash-map" too, and the other way around. So "first_name" on the
list also refuses "the first name", and "todo" refuses "to do". A name with a capital
inside it, like `forEach`, only covers itself. List both spellings of a word with a digit
("base64", "base-64"), and list code with its spaces: "n - 1" covers "n-1".

With `interviewer: true`, `staff/facts.md` has three parts:

- **`## Facts`**: a list of `- **A question a fellow might ask?** The answer.`, 40 words at most
- **`## Theirs to decide`**: questions that are really the exercise, so it hands them back
- **`## Closing`**: a `**Note:**` on what the work should cost and what breaks it, then
  `**Written question 1:**` and `**Written question 2:**`, 60 words at most

Fellows read the facts and the two questions when the interviewer is out, so
nothing from the `neverSay` list can be in them.

## Data science

The same files, with four differences for a problem that says `track: data-science`:

- **Python alone is enough.** Leave out `starter.ts`, `staff/solution.ts` and the TypeScript name in `tests.json`. Web dev needs both languages
- **No app map needed**
- **Datasets** go in `data/`, for any kind of item on either track: UTF-8 text, 512 KB for each file, 1 MB and ten files for a problem. A name has small letters, digits, `-` and `_`.
  Link to a bigger one in `problem.md`. Code opens `data/plants.csv`. Fellows can read all of it, so no answers in there
- **Packages** go in the settings of a code or writing item, by the name you install them with. Only ones [Pyodide](https://pyodide.org) has, so they can run in a browser:

```
track: data-science
packages:
  - numpy
  - pandas
```

**What doesn't work yet:** the code box on the page has no packages and can't open a dataset. The page says so, and fellows run that code on their own
computer. `pnpm homework:import` does run the solution with both, and downloads the packages for that. Notebooks have no place in the format yet.

`lib/homework/data-files.ts` is the one reader of what's in a dataset. A changed dataset makes a new version of the problem.

## Checking and importing

```bash
pnpm homework:import examples/homework      # checks the files and runs the solutions, sends nothing
```

`--send` also posts the files to `POST /api/admin/homework/import`, with
`HOMEWORK_IMPORT_URL` and `HOMEWORK_IMPORT_TOKEN` set. The platform checks them
again and saves them all, or none of them. The route is off until the token is set.

An instructor can also press **Resync** on `/admin/homework`, which reads the semester's repo on GitHub: [homework-repo.md](homework-repo.md).

An import only makes drafts, and a draft goes out at its time ([below](#when-it-goes-out)). A changed
problem gets a new version, and a fellow who has started keeps the version they
started with. Hints and the interviewer are on or off as in the version that's out in a section.
Once a problem is out in one section, an import can't move it to another week,
position, kind, section or track, or change what it's drawn with, what it opens after or who gets it.

A problem is for web dev unless its settings say `track: data-science`. A problem for one section has that section's track. An instructor sees and publishes only the homework of their own track.

### Solutions

A TA or an instructor of the track sees how a problem can be solved, in a box that's closed at first: on the problem's page, next to a fellow's answer, and in the preview. Without one it says **No solution yet**.

- `lib/homework/solutions.ts` is the one reader. Nobody who's a fellow in that semester gets one, also when they're a TA of the other track. Platform staff who don't teach don't either
- No request to the router has a solution in it, and neither does anything a fellow loads. `lib/homework/solutions-db.test.ts` checks both
- A changed solution makes no new version. It takes the place of the one with the newest version, and nothing waits for **Publish now**
- A solution that's not in the files anymore is taken off the newest version too. A code problem always needs a solution in each of its languages, because the command checks the tests with them
- The platform never runs code, so only the command checks that a solution passes the tests

To see another folder locally, set `HOMEWORK_DIR` in `.env` before `pnpm db:seed`.

## When it goes out

`lib/homework/out.ts` is the one place that decides what's out, in which version. Every page and route asks it, so
don't ask `publishedAt` yourself. Nothing runs at that moment: it's out from the first request after its time.

- **The time** is the start of that week's class, in each section. It isn't copied, so it moves when the class moves
- An instructor can pick another time on `/admin/homework`, or hold it back: for a week or for one item, in one section or more
  (`homework_dates`). What's set for an item counts more than what's set for its week
- **Before its time** a newer import takes the place of the one before. **After it** a new version, or a problem that came late, waits for **Publish now**
- **Publish now** is for one section (`homework_publications`) or for all of them (`homework_versions.publishedAt`), also ones that are added later
- **What's out stays out.** Before a class or a time changes, `keepOut()` writes down what went out by itself
- **No class that week** means no date, and the schedule says so
- Part 2 also needs their own Part 1 turned in. The schedule warns when Part 1 isn't out by then
- A fellow who moves to a section where it isn't out yet keeps what they already work on
- Times are New York time, also in the week the clocks change
- `homework.date_set` in the audit log says who changed a time. Nothing is written when homework goes out by itself

Why: [the record](adr/2026-12-27-homework-goes-out-with-its-class.md). `lib/homework/dates-db.test.ts` tries every way in a second before and at the moment.
A new way in goes in there too.

## Sections and dates

A week's homework is due when that section's next class starts
(`lib/homework/weeks.ts`). So the class dates are the only dates to set, apart from the two of [project pitches](#project-pitches-and-rankings). They
come, with the members, from a JSON file that stays on an instructor's computer:

```json
{
  "semester": "spring-2027",
  "sections": [
    {
      "name": "Friday 3:00 PM",
      "slug": "friday",
      "classes": [{ "week": 1, "startsAt": "2027-01-29T15:00:00-05:00" }],
      "members": [{ "github": "example-maya-okafor", "role": "FELLOW" }]
    }
  ]
}
```

```bash
pnpm homework:sections ~/sections.json           # says what it would set
pnpm homework:sections ~/sections.json --save    # saves it to DATABASE_URL
```

A fellow in it can have `"interviewPrep": true`. It's saved with their section and nothing goes by it anymore: who has to do
an [Interview Prep Task](#interview-prep-tasks) goes by their team. So put a fellow who has it on a [team without a project](teams.md) too,
before their first task is due: one that was due before they joined stays optional.
A section is web dev unless it has `"track": "data-science"`, and keeps the track it was saved with.
An older file that says `cohort` in place of `semester` still works.

What changes goes to the audit log: `section.added`, `section.changed` (a new name, or the
weeks with another class date) and `section.member_added`, `member_changed` or
`member_removed`. The script doesn't know who runs it, so nobody is named. Saving the
same file again writes nothing.

People are added by GitHub login, so they can be added before they first sign
in. `--save` looks each new login up on GitHub, stores the account's number and says whose it is, so check the
names. The place stays with that account when the login changes. Without `GITHUB_CLIENT_ID` and
`GITHUB_CLIENT_SECRET` in `.env`, GitHub allows 60 lookups an hour. Never commit a file with real people in it.

The file gives nobody an account role. An instructor or a TA who doesn't have theirs in the section's track yet gets the place, and it opens nothing until
staff give the role ([permissions.md](permissions.md#instructors-and-tas)). The script lists them.

Someone whose account was removed stays out, also when they're still in the file. The script says who it left out.

In the made-up data for development, Maya Okafor is a fellow in the Friday section, Priya Nair and Jonah Weiss are its
TAs, and Carlos Benitez and Ines Duarte are the instructors. The class dates move with the day you
seed, so Week 2 is always open.

## Attendance

Every section of every track has it, at `/teaching/attendance`. The rules are in `lib/attendance/marks.ts`, and reading and saving in `lib/attendance/service.ts`.

- **Who:** the section's own TA and the instructors of its track (`canReviewSection`). Another section's TA gets a 404. Nobody marks themselves
- **Marking** opens an hour before class. Excuses ahead can be set any time before
- **Excused or Unexcused** is always someone's choice. `excused: null` means nobody chose yet, and a class with one of those can't be confirmed. For a
  fellow who changed sections before anyone chose, it counts for nothing (`outcomeOf`)
- **One class a week** counts for a fellow who changed sections (`onePerWeek`), the same on their own page and for the list of who's ready
- **A request to be excused** can be answered while it counts against the fellow, also after they changed sections. Confirming the class closes the
  ones that don't count anymore and deletes what was written, with the reason of an absence for someone who came after all
- **Only a confirmed class counts** (`class_sessions.confirmedAt`). Until then it reads "Not marked yet" and holds nobody back. After that the marks are locked until **Change the marks**
- **What holds a promotion back** is an unexcused absence or camera in the last sprint that's over (`lib/badges/ready.ts`). Late to class doesn't. `lib/badges/waiting.ts` tells the fellow, from the same rules
- **In person** there are no cameras. The JSON file of the sections can say `"inPerson": true` for a class, and the page can change it
- **A new file** that leaves out a class with marks keeps that class
- **Speaking** is for calling on people, and is in nothing that a fellow or staff can open. The wheel gets first names only
- **The audit log** has who confirmed a class, opened it again, and excused someone or not while it was confirmed, on every track. It has no reasons, and nothing about speaking
- **The live part** (`lib/attendance/live.ts`) shows who's in the meeting, whose camera is on and what just happened, next to the marks. All of it comes from one `LiveSource`, a function that the page listens to in the browser. A real meeting only has to be another one.
  No meeting is connected yet, so the page of a real class doesn't have it
- **The meeting marks people** (`meetingMarks`), and the marks count once the class is confirmed. It fills in what nobody tapped (`fromMeeting`), and `stateBy`, `cameraBy` and `partBy` say who set each part:
  - here, or late when they first came more than `sections.lateAfter` minutes after the start. Nobody is late when the page itself came in after that
  - the camera, by how much of their time in the meeting it was on (`cameraShare`, in percent). Under `sections.cameraShare` it's off. That needs five minutes of someone, and the page there for half of the class so far.
    A breakout room, being out of the meeting and time that the page missed don't count. There's no percentage for someone whose camera can be off
  - whether they spoke. Turning on a microphone isn't enough
  - never an absence, and never Excused or Unexcused
- **Only the marks and the percentage are saved.** The events stay in the browser. An instructor changes the two numbers at the bottom of the list of classes (`saveRules`), and it goes in the audit log
- **A made-up class** at `/teaching/attendance/made-up` plays a meeting of a minute and a half, a minute of class in each second, with names nobody has to have. Its people and marks are only in the browser. The link is under the list of
  classes, on your own computer and for a made-up person on staging (`madeUpClassOn`). Anywhere else it's a 404
- The meeting gives names and no accounts. The same name is matched by itself, and whoever teaches the class picks the others. A pick holds until the page is reloaded
- Nothing goes to or comes from a spreadsheet

Why: [a class counts once it's confirmed](adr/2026-12-29-a-class-counts-once-its-confirmed.md), and [the marks from a meeting](adr/2026-12-29-marks-come-from-the-meeting.md).

## The pages

| Page | What it is |
| --- | --- |
| `/homework` | Every week that is out, the current one first. A finished one is folded, and `weekHref()` opens it |
| `/homework/week/[week]/[slug]` | One problem: the text, the app map and the place to answer |
| `/homework/week/[week]/[slug]/claim/[part]` | One part of a weekly entry that got "not yet", to change and send again |
| `/homework/review` | A section's grid: a row for each fellow, a column for each item |
| `/homework/review/[id]` | One fellow's work, to read, and to flag for class. **Previous** and **Next** go through the same item in the section, by name, to the work that opens in the grid (`loadNeighbors`) |
| `/homework/share` | The answers flagged to share in class |
| `/teaching/projects` | A section's voting list, its pitches and the two dates |
| `/teaching/projects/picks/[id]` | What everyone in a section picked, to put them on teams |
| `/admin/homework` | When every item goes out in each section, and its drafts, for an instructor. Also the coming semester, when they teach in it |
| `/admin/homework/[id]` | A version the way a fellow would see it, its hints, and **Publish now** |

A TA or an instructor sees the fellows' pages with a note that no work is saved.

**Saving.** The page saves a second after someone stops typing, and once more
when the tab is hidden (`lib/homework/draft-saver.ts`). Until its scripts have loaded nothing
could save, so the boxes don't take any typing yet and the page says so (`use-ready.ts`). If saving
isn't working, the page asks before a link or the Back button takes them away from it
(`ask-before-leaving.ts`). Signing out asks too, before it happens. Safari and Firefox before 2026 can't ask on Back. Each save names the one
it builds on, so a tab that is behind gets a 409 and a message, and never writes
over newer work. When the server refuses a save (a 422), the page shows the
server's own reason. When an answer gets lost on bad wifi, the next try has the same
name and a higher number, so the page isn't taken for another tab. A save also
says who opened the page and which version it shows. Work starts on that version,
even if a newer one came out since.

Until a save goes through, the page keeps what it holds in the browser (`lib/homework/kept-work.ts`),
and says so when saving isn't working. It only asks before they leave when the browser won't keep it.
The next time that fellow opens the problem in that browser, `components/homework/kept-answer.tsx`
puts the work back and saves it. If the work was changed somewhere else since, they see both and pick
one. The copy goes by the fellow's account, so nobody else who signs in is shown it. It's deleted
once it's saved, or after 30 days.

Turned-in work can change until it's due. Work that isn't turned in can still
change after that. One part of a weekly entry can stay open longer ([a claim that got "not yet"](#a-claim-that-got-not-yet)).

**Turning in** (`lib/homework/turn-in.ts`). Work turned in after the due date is
marked late and can't change anymore, and the page says so first, even when the due date
passes while it's open. Late is worked
out from the two dates and never stored. So when a class date in the sections file
changes, what counts as late changes with it, and late work can open up again.

**Hints** (`lib/homework/hints.ts`). Four for each problem, in order. The first
needs something written, and the next one opens once the work changes. Spaces
don't count as a change. Twelve a day for each fellow, New York time.

Haiku writes the hint from the problem, the fellow's work and the instructor's
note for that hint (`lib/homework/write-hint.ts`). Drawings reach it as a list of
boxes, tables and arrows (`lib/homework/work-text.ts`). It never gets the
solution or anything from the fellow's account. What they typed goes as it is,
and the page says so before they ask. A hint that fails a check in `lib/homework/hint-rules.ts` is asked
for once more, and after that the fellow gets the one in `staff/hints.md`. That
one also shows when Haiku is down or isn't set up, so hints always work.

**The interviewer** (`lib/homework/interviewer.ts`) is a typed chat that takes the
hint button's place when a problem has `interviewer: true`.

- The server decides what may come next, and Haiku only writes the words
  (`lib/homework/ask-interviewer.ts`). Haiku labels each reply an answer, a
  question or a closing question, and each label has its own checks
  (`lib/homework/reply-rules.ts`). One more try, and then a written line.
- **I'm stuck** gives the four hints, in order. The next one opens after a change,
  or after they say what they tried.
- **I'm done** brings the closing note in, and two closing questions. One press is enough: their
  answer to the first brings the second, which starts from what they said and is about the other of
  cost and what breaks it. When they ask something instead, it answers and asks the first one again.
  Haiku says which of the two it was (`answered`), and a reply that doesn't go with it is asked for once more.
  When they can't type, one press gives both written questions. It doesn't turn anything in.
- Their answer to the second one ends the interview, with a line that's the same for everyone (`WRAP_UP`), so it can't
  say anything about how they did. They can still ask things after it. The button is gone once the questions are asked, also when they change their work.
- It gives no feedback. That comes from the staff, and it says so when someone asks. It gave feedback once, so
  `chat_messages` and the token pages still count those rows, and a chat or a file a browser kept still shows it, with `feedbackNote` under it.
- **Changes to their work** between two messages go to it as short lines (`work-changes.ts`), each before the message that came after them. So it doesn't apologize because something
  is there now that wasn't. The page works them out, because we keep no older work: the chat in the browser has what the work was at their last message (`seen`), and what changed before each one (`changed`).
  Eight lines at most each time. Moving a piece isn't a change, and for code or writing it's one line. Spaces count only in code. The server treats them like the fellow's own words
- **Which tests pass** goes to it with a message or **I'm done** (`test-run.ts`): each test's name and how it went, and never what the code gave back.
  The tests run in the fellow's browser, so we only have its word for it. It sends the results and no words, and the names come from the problem in our database.
  They only count for the version and the code they ran on. After a change it hears that the tests haven't run yet. It asks about a failing test, and never says why it fails, what to change,
  or that the code is right when they all pass. We don't save any of it. A TA or an instructor who tries the chat sends none
- The chat starts with a line that says it's AI and can be wrong, that it isn't graded, and that the platform doesn't show the chat to staff or anyone else (`INTERVIEWER_NOTE`).
- 30 messages for a problem and 60 a day. Past that, or with no Haiku, the page
  shows the facts, and the buttons give the written hints and questions. Every ask but the hint button's also counts toward [150 a day](ai.md#what-it-used) (`ai-tries.ts`). Past those it's the same as past 60 messages.
- When someone writes that they may be in danger, the page shows 988. That message
  isn't saved on the platform or in their browser, and nobody is told. We notice the
  plain ways to say it ourselves (`lib/homework/reply-rules.ts`), also with no Haiku. Haiku notices more, so that message has gone to Claude.
- A hint whose reply was lost comes back the next time they press the button.

**A TA or an instructor** who opens the problem can talk with it too, in a chat of their
own (`withTalker`). It works from the problem alone, and reads no fellow's work and no
other chat. They don't have the two buttons, which go by saved work. Their rows in
`chat_messages` have `looking` set. So they have 30 messages for a problem and 60 a day
of their own, and aren't in the totals instructors see. They still can't read a fellow's chat.

**What was said stays in the fellow's browser** (`lib/homework/kept-chat.ts`),
and the platform doesn't save it or show it to staff ([privacy.md](privacy.md#what-people-type-to-claude)). A fellow
who changes computers or clears their browser doesn't have it anymore.

- `chat_messages` has a row for each line without its words: what kind it was,
  when, what it cost in tokens, whether a message can open the next hint, and a
  fingerprint of each reply. The limits, the hints and the closing questions go
  by those rows, so clearing the browser resets nothing.
- With each message the browser sends the chat so far, because Haiku reads it.
  A fellow can change what's in their browser. So the rows decide which lines
  there were, and a reply only counts when it matches its fingerprint.
- The chat is kept for each account and problem, so someone else who signs in on
  the same computer doesn't see it on the page. It stays in that browser until
  someone presses **Clear this chat** or clears the browser.
- Hints are saved in `hints` like any others, so they're there in every browser.
- **Download this chat** saves what's on the page as a text file. The page makes it
  (`lib/homework/chat-file.ts`), so there's no route for it, and nobody can ask
  for someone else's. A message that wasn't kept isn't in the file.

Instructors see totals on `/admin/homework`, with how many questions the facts
missed and what a reply takes in tokens. The bottom of `/homework` shows them the tokens of each piece of homework ([ai.md](ai.md#what-it-used)).

`useInterview` is the chat without its looks, and `InterviewChat` draws it.
Speaking and listening go in from outside: `onReply` hands over each new reply,
and `beside` puts a control next to **Send** that can fill the message box. Both
meet in `InterviewBox` in `components/homework/answer.tsx`.

With an interviewer, the problem and its app map are the first turn of the chat, the way
an interview starts, and “Back to the problem” scrolls up to it. They can read it before the page has loaded. A reply
doesn't scroll the chat when they went up to read something. On a code problem the chat is on
the left and the code is on the right. A phone shows them in that order. A design exercise is the
same, with the diagrams on the right, each in a tab, and Palette under the drawing. Next to the work, the chat stays on the screen while the work scrolls. When Haiku is out, the problem is still there.

**On a design exercise with an interviewer there's one chat.** Haiku reads each message as the interviewer, and also says if there's
something to draw in it (`draw`, in `lib/homework/ask-interviewer.ts`). There's no list of words for it.

- The page shows the reply first. Only then it asks for the drawing, from the same route as below and with the same checks. So the two sets of rules never meet, and the request
  that draws never has the facts or anything else staff wrote.
- “There's a server that saves the photo” is drawn, “should there be a cache?” is answered, and a message can be both. When it can't tell, it answers and asks. “What should I draw?” gets a question back.
- With a few diagrams, the page sends which one is open (`openDiagram`) and Haiku says which one the message is about (`diagram`). It names another one only when they do. When it can't tell, it asks and nothing is drawn. The server sends the number back, and the page opens that tab.
- Haiku reads each diagram's type. For something the open diagram's type can't show, such as a server on one for tables, it draws nothing and points at the button that adds another.
- A change belongs to the diagram it was made for, so **Use this** and **Undo** open that one. When they remove another diagram, the numbers kept with the chat move along. When they remove its own, the change stays in the chat and can't be used until they put the diagram back with **Undo**.
- The interviewer sees the drawing in their saved work, and the last changes they didn't put in (`notPutIn`), which come from the page.
- A message counts once toward the messages. It counts toward the 30 drawings a day only when it's drawn. Each of the two asks takes one of the 150.
- When the drawings are used up, the reply still comes, and the chat points at Palette. When the messages are used up, what they type goes only to be drawn (`only`, in
  `components/homework/use-chat-drawing.ts`). The platform has no row for that one, so its place in the chat isn't a whole number.
- What was drawn is kept in the browser with the reply it's under (`drawn`), and is in the downloaded file and on the dashboard. A chat from when the drawing had its own is still on the dashboard.
- An exercise with no interviewer has the chat that only draws.

**The app map** is drawn with React Flow ([React Flow draws the app maps and the diagrams fellows make](adr/2026-12-22-react-flow-for-maps-and-diagrams.md)).
Screen readers get it as a list, from `lib/homework/diagram-text.ts`.

**Design exercises** (`diagrams: tables`, `true` or `sequence`) are answered with drawings and never with photos: one to
five, each with a title and what it shows. Each has a type, `tables`, `system` or `sequence`, which is saved with it (`diagram.type`) and says which
pieces a fellow can add and what the chat draws (`lib/homework/diagram-types.ts`). `diagrams` in `problem.md` is the type of the first one, and of any
that was saved without a type. Any design exercise can have all of them. An empty one can still change. A new type goes in that file. With `false`, a writing exercise is only a text box. Fellows draw by
describing it or by hand, as below (`components/homework/diagram-editor.tsx`). Moving a box saves, and doesn't count as a
change for the next hint. A drawing is turned in with something in it and
something written under it. After that it's like any other work: it can change
until the due date, and a TA reads what was saved last.
A published exercise keeps what it's drawn with. For another way to answer,
import a new one.

A **sequence** (`lib/homework/sequence-changes.ts`) is saved the same way. Who takes part is in the order of the
nodes, from left to right, and what happens is in the order of the arrows, from top to bottom, so places on the page
don't count. `reply` makes an arrow dashed. An arrow can go to where it starts, and the same one can be there twice.
It isn't drawn with React Flow: the picture is a grid (`components/homework/sequence-picture.tsx`), so a long label
makes its row taller and a wide one scrolls on a phone. Everything can be done from the lists next to it. The arrows
have numbers, and the chat uses them. There are no loops, choices or notes.

An arrow between tables can be on a column at each end (`sourceColumn` and
`targetColumn`), which is how a foreign key is drawn: the column it leaves gets an FK
tag, and the one it points at is highlighted. A table's primary key (`keys`) gets a PK tag, only when
the fellow says which column it is. Without columns the arrow is dashed. Nothing puts
an arrow on a column because their names match. Seeing that is part of the exercise.

Each piece of a system has the shape people give it on a whiteboard (`lib/homework/diagram-pieces.ts`):
a window for a browser, a cylinder for a database, one on its side for a queue, stacked pages for
file storage and a cloud for an outside service. The rest are boxes with an icon. Arrows go around
the pieces and next to each other (`diagram-routes.ts`), and ones on a column stay on its row.
A drawing looks at 100,000 ways at most. With more, the arrows that are left take a direct way.
Boxes snap to a grid of dots, 20 apart (`diagram-grid.ts`). A drawing from before that goes on the
grid when it's opened to work on, and is saved that way with the next change.

**Next to the drawing**, with no interviewer, are two tabs. Chat comes first, because saying what you want to build
is the practice. Palette has the same things by hand. One click on a piece picks it, and shows the dots
its arrows start from. A double click on a piece or an arrow opens its form there, with the name
ready to type over. While Palette is open, one click goes to the next thing. What they changed is kept, and when it can't be, the form stays and says why.
Saving leaves the form open. A click on an empty spot closes it, and nothing is picked then.
Both tabs stay on the page, so nothing half typed is lost.

**Describing a drawing** works on every design exercise, with tables or with the
pieces of a system. A fellow types what they want, Haiku turns it into changes, and
the page shows them before they go in. Undo takes the last one back. It's a chat to
the left of the drawing, and above it on a phone. The last few messages go along, so
“call it visits instead” works. The chat stays in the browser, for each account and exercise (`kept-draw-chat.ts`), so it's there after a
reload or a new sign-in, until they press **Clear this chat**. The platform doesn't save it. Undo works until they change something by hand or leave the page. Moving a box doesn't count.
**Download this chat** saves it as a text file (`chat-file.ts`), made on the page like the interviewer's.

- It draws only what they say, because choosing the tables is the exercise. The
  prompt says so, and code checks it (`lib/homework/describe-drawing.ts`): a new name has to be
  words they typed next to each other (`own-words.ts`), and an arrow is drawn only
  when they say that those two connect: a sentence names both, or names one and says “it”.
  What fails is left out, and the page says so without naming it.
- A name one letter off still finds a table, column or piece that's drawn, unless it could be
  two of them. A new name keeps their spelling. It never matches by meaning: “client” isn't
  `customer`.
- Sentences copied from the problem don't count as a description.
- A fellow can still list the wrong tables, and it draws those.
- What they type isn't saved. `drawing_asks` has a row for each time, for the limit of
  30 a day and what it cost in tokens.
- In a system (`diagrams: true`), saying what one piece does to another draws both and the
  arrow. It never adds a cache, a queue or anything else they didn't mention.
- An arrow is on a column only when they said that column is its end.
- A TA or an instructor who looks at the exercise sees both tabs. The chat tells them nothing was sent.
- With no Haiku there are no tabs, and the forms are under the drawing. When Haiku stops
  answering or the day's limit is reached, the chat says so and points at Palette.

**The weekly entry** (`kind: ENTRY`, `lib/homework/entry.ts`) is self-advocacy: one
claim for each dimension (Agents, Execution, Ownership and Collaboration), with a
sentence or two on why it's strong and something that shows it: a link, or for Agents a
few turns they picked from a chat (`picked`). Older entries can have turns they pasted (`turns`) or a link there. The page and
the save both hide what looks like a key, a password or an email address in those. Where a fellow has nothing strong to
claim, they say what they did and what's next, and they can leave that out, so
turning in only stops for a missing sentence or a broken link. The platform counts
nothing and promotes nobody. It has no hints and no interviewer, so it's one
`problem.md` a week with `hints: false`. It's turned in like everything else, as one
item with all four there, and who helped them. Their TAs, instructors
and the staff of their track decide whether each part counts as evidence. A fellow and whoever
reviews them see the entries from other weeks under each one.

**What each level asks for** is in `lib/badges/ladder.ts`, once, for the advancement pages, the entry and `/docs/levels`. Only web development has this ladder
(`usesLadder`). A fellow and whoever moves their level see that level next to the next one. A TA sees all four at once, folded.

### The entry page

While a fellow can still change their entry, its page has two sides (`components/homework/answer.tsx`):

- **Your work this week** (`entry-work.tsx`, one line that opens on a phone, so the writing comes first) is only theirs: homework from the server (`lib/homework/entry-work.ts`), and the chats and
  sessions this browser kept. **Use** puts the link of homework they turned in in Execution, Ownership or Collaboration. That link
  (`workLink()`) opens for them and the TAs and instructors of the track, and for nobody else.
- **Your entry** is what others read.
- **Pick a part** (`pick-turns.tsx`) shows a chat turn by turn, already without what looks like a secret. What they check shows next to it the way staff
  will read it, and goes in Agents only when they press the button.
- **Once it's turned in** (`turned-in-entry.tsx`), the page shows each part with its feedback instead of the boxes. Until the entry is due, **Change it** opens the box of one part, and asks first when that part was accepted.
  After that, only a part with "not yet" can change, until the semester is over, and it comes first.
- The entry keeps the words of those turns, who said them, which kind of chat it was, and where something in between is left out. It has
  no date, title or id, so nothing leads back to the rest of the chat.

### The advancement page

`/me/advancement` is the fellow's own. `/fellows/[id]` has the same for the staff of the track and
its instructors, for whoever may change that fellow's badges (`managesFellow`).

| Part | The fellow | Staff and instructors | From |
| --- | --- | --- | --- |
| Level and badges | All of them, with the switches | All of them, and they change them | `lib/badges/service.ts` |
| Week by week | Counts | The same counts | `lib/badges/weeks.ts` |
| Kudos | Only the ones where the writer picked them from the list | Also a full name or a GitHub login, marked as not seen by the fellow | `lib/badges/advocacy.ts` |
| Kudos they gave | One each sprint, with a check mark | The same | `lib/badges/evidence.ts` |
| Self-advocacy | What they turned in | The same | `lib/badges/advocacy.ts` |
| Feedback on each part | A check mark on what's accepted, and the notes | The same, and they give it. TAs of the fellow's section give it in `/homework/review/[id]` | `lib/badges/feedback.ts` |

**Ready to review** on the Badges page (`?ready=1`) lists who can be looked at for the next level (`lib/badges/ready.ts`): below FE4, everything that's due
is in or excused, at most two late in the last two sprints, and a sprint is over since `badges.levelAt` with an entry turned in. A sprint is over once
everything of its last week is due. A level given from then on is for that sprint, until the next one is over, so whoever moves up at the Week 6 call is back on the list for the one in Week 8. It never looks at what an entry says. In the last sprint that's over, a confirmed
class can't have an unexcused absence or camera. A track without sprints
in `lib/team-badges/sets.ts` doesn't have this list.

- **Counts only.** Staff who don't teach never get a title, an answer, a draft or a reason. Homework someone asked to be excused from counts as
  missing once it's due, until someone says yes, so the page doesn't tell that they asked. Results of homework aren't there.
- **A late week pauses the count** and never sets it back to zero.
- **Kudos go by the profile the writer picked** (`to`), never by a name, because anyone can change their own. Kudos from before the form said so have no
  `to`. For staff, two fellows with the same name are told apart by their login. Writers who are closed or were dropped are left out for the fellow,
  and someone who was dropped gets none.
- **Kudos are one way to support Collaboration at FE4,** and don't count toward FE2 or FE3. The pages say so, and never how many someone got: they're given unevenly, so a number would look like a score
- Staff only see kudos from writers they look after too.
- **Feedback is for the words that were read** (`evidence_feedback.words`). When the fellow changes that part, it isn't accepted anymore. The page says which words it
  showed, so nobody accepts others. Who gave it is in the audit log, without the note.
- **An answer is "accepted", "not yet" or only a note.** "Not yet" needs a note, and it stands until someone accepts that part, also while the fellow changes it. A note alone isn't an answer to a part that's still open. An answer and
  the removal of an account lock the same row of `users`, so no answer is saved for someone whose account is gone
- **Every answer is kept, and the newest counts.** Each is a row with what the part said then (`claim`), the first one first (`roundsOn()`). The same answer to the same words changes the row, so a typo in a note doesn't become a second
  one. **Take back** deletes the last answer, and then the one before it counts again. What a fellow changed and nobody answered isn't kept, so they can still fix something they didn't mean to share.
  `/me/advancement/claims/[id]/[part]` has all of it in order for the fellow who wrote it (`lib/badges/claim-history.ts`), and finds it only for them. `rounds` comes with `feedback` and never without it (`loadReviewedWork()`, `lib/badges/advocacy.ts`), because the same people read both. The section grid and the lists don't load the earlier words
- **A part that got "not yet" can be sent again** after its week is due ([below](#a-claim-that-got-not-yet)). `resentAt` on the answer says when
- **A claim is for the fellow's next level**, and at FE4 for FE4 (`goesFor()`). `save()` reads their level and writes it to `evidence_feedback.level`. The page only says which one it showed (`seen.goesFor`), and
  when that isn't right anymore, nothing is saved. A new note on an accepted part keeps the level it had. What was accepted before there were levels has none, and doesn't count until someone accepts it again.
  The fellow sees the level too. `level` comes with `loadReviewedWork()` only for whoever may answer, so a TA sees it for their own section and no other. In an entry of an earlier semester it's null: the feedback is there to read, and takes no answer (`isRunning()`)
  ([the decision](adr/2026-12-31-claims-are-for-the-next-level.md))
- **Whoever reads a part again sees what changed since the last answer** (`lib/badges/new-words.ts`): the words and the link that are new are marked, word by word, and the version that got the answer is under it. It compares the part as it is now
  with the newest of `rounds`, so it's only for the people who get those. On `/homework/review/[id]` the parts that changed come first. Whoever answers
  for the section also has "1 claim sent again" on the dashboard (`sentAgainSections()`), because the section's list opens on the newest week
- **An open claim closes when the fellow moves up** (`closedByMoving()`), because it was for the level they have now. A new answer opens it again, for the next one
- **What it adds up to** is in `lib/badges/toward.ts`: the next level needs all four parts accepted for that level, and earlier sprints count. A sprint without an accepted
  claim is a reason to check in, and holds nothing up. Parts without feedback are counted apart (`unreadParts()`), and the page and the note don't say that something is missing while there are any. `?ready=2` lists who is ready and has all of that. Nothing here moves anyone
- **The note after a sprint** (`promotion_notes`, `lib/badges/promotion-notes.ts`) starts from the check marks, the levels and the notes, in `draftNote()`. The fellow's North Star is in the same row (`northStar`): only what a person wrote, carried over from the note before, and the newest note's is the one that counts (`northStarNow()`). It's for the sprint that was over last (`sprintsOver()`). That's from the class where teams demo it, in Weeks 5, 7, 9 and 11, and the promotion calls are a week later. The last sprint is demoed in Week 12 and over in Week 13, with its homework and the last call, so until then the note is about the sprint before. No AI is
  involved. The first version is only on the screen of whoever writes it. What they send is saved, and the fellow reads it on this page. The audit log has who sent it, without the words
- **Worth a check-in** (`lib/badges/check-in.ts`) is for whoever teaches the fellow, on `/fellows`. It's worked out when the page opens and saved nowhere. Staff
  don't get it, and it's in nothing the fellow can open. A TA sees "No one helped, twice in a row" in the grid of their own section, and "Nothing was accepted in Weeks 5 and 6" once they answered everything from that sprint (`noneAccepted()`)
- **One kudos each sprint** (the sprints of the track in `lib/team-badges/sets.ts`): anyone they named in an entry that's turned in. Nobody approves it. A track without sprints
  there doesn't show it.
- No score, no order by who's best and no summary by a model.
- Pull requests, reviews and issues aren't there. The platform only has them for a repo that staff put on a team, once it has CTP's app ([github-app.md](github-app.md#how-it-works) says
  what's kept), and that's for the team's page. Don't put a number from them here.
- The ladder (`components/advancement/level-ladder.tsx`) draws the steps it's given, so another program can have its own.

The entry also asks who helped them this week, and how. They finish a sentence for each
person: “[Name] helped me with ___, and now ___.” The name box lists every other fellow in
the cohort who isn't hidden in the directory (`loadHelpers`), takes any other name they type, and has “No one this week”. Kudos are saved here and nowhere else. A fellow picked from the list reads theirs, and the form says so. No one is a full answer. The page says that someone will check in then,
and `/homework/review` says “No one helped” under that entry for the TAs and the
instructors of the track. No other fellow sees that.

**Find good turns with AI** is on the page where a fellow picks turns. Haiku reads that chat or session and suggests up to three moments and one thing
to try next time. The page marks them, and picks none. The rules are the same for each kind of chat, with other things to look for
(`ABOUT` in `lib/homework/read-log.ts`).

- `lib/homework/ai-log.ts` gets the log ready in the browser. From a session file it
  takes only what was said, without files that were read, what commands printed or the agent's own summary of a long session.
  Pasted text and plain text files stay whole, so the fellow has to look those over. It
  hides keys, passwords and email addresses it recognizes (also in a diff or a `curl -u`), cuts long turns, and keeps
  the last 40,000 characters. It can't recognize every secret, so the fellow sees
  what would go and can cut more before they send it.
- The server hides secrets once more, and `lib/homework/read-log.ts` checks the
  reply. Each suggestion is a short exchange: two to four turns of the fellow and the
  agent. Every turn has to be in the log, in that order, and said by who it says
  (`lib/homework/exchange.ts`). The fellow is always in it. Where something was left out it says “[…]”. Pasted text that
  doesn't say who said what can't be checked for that, so there Haiku says who it was. When nothing in the reply can be
  shown, the fellow can ask again. Nothing can grade them.
- The platform doesn't save the log, the chat or the suggestions. The fellow's browser keeps the cleaned log
  (`kept-sessions.ts`, below). `log_reads` has a row for each one read,
  for the limit of five a day and what it cost in tokens.
- With no Haiku, there's a list of moments to look for instead of the button.

**Asking to be excused** (`lib/homework/excuses.ts`) is the other choice for every
item, before or after it's due. The fellow writes a reason, and the section's TA or
an instructor says yes or no on `/homework/review`, with one click. They can change
their answer.

- Everything has to be turned in or excused in the end. Late work counts. What's
  past due with neither shows as **Past due**.
- After a no, the fellow can ask again or turn the work in late.
- An answer is for the reason it was given to. When the fellow asked again since, the
  answer isn't saved and the page shows the new reason.
- There's nothing to ask about an [Interview Prep Task](#interview-prep-tasks) that's optional for them, so the page doesn't offer it and the server refuses it.
- Excused work is never late. When a fellow turns it in anyway, the excuse stays and
  only its reason goes away. Without a yes, turning the work in takes the request away.
- A request can be taken back while it waits, and its reason goes with it. An answered one can't, also not through the API.
- A reason can be private. Only the fellow, their section's TA and the instructors
  read it. It never goes to Claude, a log, an export or an analytics view. An export
  can say Excused or Asked in the item's own column.
- **Someone who joined late** (`lib/homework/late-joiner.ts`, `POST /api/admin/homework-excuses`) can be excused from everything that's still open from before a week, at once, by the staff of
  their track or an instructor. That makes approved rows without a reason, because nobody asked, so they aren't in the list of answered requests. **Take back** deletes the ones without a reason
  where nothing is turned in. What the fellow had asked about gets a yes and keeps its reason. The page gives a number and never a title, and the server refuses when the number changed. The audit log has one line for all of
  it: `excuse.old_work` or `excuse.old_work_taken_back`, with the number, the week and how many had got a no
- Each answer writes `excuse.approved` or `excuse.declined` to the audit log in the same
  transaction, with the homework and the answer before it. Never the reason. It locks the two accounts and then the request, in the same order as excusing everything at once

**Sharing an answer in class** (`lib/homework/share.ts`). A TA or an instructor who reads an answer can flag it
to be shown in class, with a **Note for Fellow**, like what to talk about. `/homework/share` lists
what's flagged in a section, the one flagged last first, for interview problems, design exercises or both. When the class goes over
them is up to whoever teaches it, so nothing here knows the syllabus. An old link with `?review=` shows everything.

- Whoever can read a fellow's work can flag it. The work has to be turned in. The
  weekly entry can't be flagged.
- The fellow sees the flag and the note on their homework page. Other fellows see
  neither. The note never goes to Claude, an export or an analytics view.
- Flagging, another note and taking the flag off write `share_flag.added`, `note_changed` or
  `removed` to the audit log in the same transaction, without the note.
- The count is on **Who turned in what** and on the dashboard of whoever teaches the section. The grid has a small flag on the answer.
- Taking the flag off deletes its note.

**The grid** comes from `loadSectionGrid` in `lib/homework/review.ts`. Its
columns are in the order fellows see the items, `cells` lines up with `columns`,
and each column carries its heading in the backup sheet. The table puts them under one
heading for each week, with the due date. Fellows who haven't
signed in yet have a row too. It opens on this week, or on the last one before it that has homework out.
Every week together is `week=all` in the address. What's done and past due counts only the weeks that are shown.
Only what needs someone keeps a filled pill (`quiet` on `ProgressBadge`): late, past due and asked to be excused.
A weekly entry also says how far its feedback is, for whoever `canAnswerFor` lets answer it, like on the entry's own page.
An [Interview Prep Task](#interview-prep-tasks) says for each of them if it's required,
optional, or something they chose to do.

### A claim that got "not yet"

A part of a weekly entry whose newest answer is "not yet" stays open until someone accepts it, also after its week is due. The rest of the entry closes as always, and so does a part that's accepted,
has only a note, or that nobody answered. `sendClaim()` (`lib/homework/send-claim.ts`, `POST /api/homework/items/[id]/claim`) puts one part in place:

- The fellow can send it as often as it takes, also while the last one still waits for a look. It ends with their semester (`isRunning()`), also for someone without a place in the next one, and when they're dropped
- When they turned the entry in stays the same, so it's never late. Their level doesn't change
- It has to say something new, and pass what turning in asks of that part
- The words that got the answer are kept with it. A version that nobody answered is gone once they send another
- The page says which words and which answer it showed. When either changed since, it gets a 409. The same words sent twice are fine, because the first answer can get lost
- Before the due date the entry's own page saves that part with the rest, as they type
- `/homework/week/[week]/[slug]/claim/[part]` is the page for it, with the note, the claim and what got that answer. It opens only while the newest answer is "not yet". What they type stays in this browser until
  they send it (`lib/homework/kept-work.ts`), because nobody should read half a claim
- `loadOpenClaims()` (`lib/homework/own-claims.ts`) is what waits for the fellow, on `/me`. One that waits for another look isn't there

## Interview Prep Tasks

An Interview Prep Task is work in a repo of the fellow's own, in two
parts, a week each. Each part is an item of its own (`kind: REPO`), with its own week,
due date and folder, and one `problem.md`. What a fellow turns in is the link to a
pull request, one for each part. Turns from their agent log go in the weekly entry, so there's no second place for them.

- The field takes `https://github.com/<owner>/<repo>/pull/<number>` and nothing else (`lib/homework/pull-link.ts`), and not a pull
  request they turned in for another part. We never ask GitHub if it's there. Once it's turned in, a link that doesn't fit isn't saved over the one
  their TA may be reading. Links to a repo that were turned in before stay as they are.
- `interviewPrep: true` in `problem.md` puts it at the end of its week, and makes it optional for whoever has a project.
- `opensAfter: tidy-notes`, in Part 2, names Part 1's folder without its number. A
  fellow gets Part 2 once their own Part 1 is turned in, late or not, in either section.

Until then the server sends nothing of Part 2, not even its title. The week says that
something opens there, and links to Part 1. Every page and route for fellows asks with
`openTo` (`lib/homework/fellow.ts`), so a new one should too. Being excused from Part 1 doesn't open
Part 2. On `/homework/review` it says “Opens after Part 1”, and it never counts as past due.

**Who has to do it.** Every fellow of the track sees it, can download what's there, turn it in and use it as evidence. It's required
only while someone is on a [team without a project](teams.md) (`teams.noProject`). `isRequiredOf()` in `lib/homework/required.ts` decides that, for every page and count.

- It goes by the team they're on now. One that was due before they joined isn't required, so nothing is suddenly late. Going from one such
  team to another within a day doesn't start over. What they turned in always stays.
- When a team that had a project becomes one without, its people joined it before that. So the tasks that were due since they joined are required too, and staff can excuse them.
- When it's optional it has no due date for them (`whatCounts()`). It's never late or missing, and it can change after it's turned in. It isn't in the grid's
  counts, the weeks on Advancement, who's ready to move up, what's still to do, or the team's homework badge, also when they turn it in.
- `withoutProject()` in `lib/homework/without-project.ts` asks about all the people of a page at once. Don't ask for each person or item.

### Starter code

The first part of an Interview Prep Task can have a `starter.zip`: a folder that's a git repo already. Fellows download it on the problem's page, push it to a repo of
their own, and turn in a pull request. Later parts link to the part that has it.

- **It stays byte for byte the same,** its `.git` folder too. `pnpm homework:import` prints its SHA-256, and a download has the same one
- **Making one:** `git init -b main` in an empty folder, commit with a made-up name, add more branches if the task needs them, open `main` again, and zip the folder with its `.git`. The name
  on the commits is what fellows see
- **1 MB at most.** It's a row in Postgres, with the version. A changed zip makes a new version, and a fellow who has started keeps the one they started with
- **The import looks through all of it,** every branch and the git history too (`lib/homework/starter-zip.ts`), and refuses names that look like staff files (`staff/`, `solution.ts`, `hints.md`,
  `hints/`, `answers/`, `answer-key`, `hidden-tests/`), lines from `staff/solution.md`, `.env`, `node_modules`, hooks, links and settings of your own, such as a remote. It can't look into packed history, so don't run `git gc` first
- **The names for staff count for branches, tags and commit messages too.** So a commit called "Add the solution" has to go, also when no branch has it anymore
- **`.git` can only have what a new repo has,** and there's one repo in the zip. Zip the folder with plain letters in its names, or the import says that a file has two names
- **Fellows open it on their own computer.** A page they open as a file can't load a script with `type="module"`, so use `defer`, or say how to start a server
- **It can't know an answer by any other name.** Whoever makes the zip still has to look
- `lib/homework/starter-repo.ts` is its one reader. Whoever has the problem on their page can download it, and it has no public address

Two things only a person can do:

- Everything new in Part 2 goes in its `problem.md`, also code. Part 1's repo is open to
  everyone, and what's pushed there stays in its history.
- Look at the schedule on `/admin/homework`, so Part 2 doesn't go out before Part 1. Someone who finished Part 1 early gets Part 2 at its time.

Only this version of the app and later ones keep Part 2 closed. Going back to a deploy from
before it would show a published Part 2 to the whole section, so roll forward instead.

Answers and hidden tests stay in the private repo. The import refuses files it doesn't know.

## Question sets

A set of questions, like interview questions or a quiz in class (`kind: QUESTIONS`). Each question is multiple choice, yes or no, or code. One set can mix them.

### The files of a question set

```
<semester>/week-02/06-park-quiz/
  problem.md            settings, and the text above the questions
  questions.md          every question, in order
  code/03/tests.json    only for a question with code, here question 3
  code/03/starter.ts    and starter.py: one language or both
  staff/code/03/solution.ts   and solution.py: one for each starter
```

`problem.md` has `kind: QUESTIONS`, and `quiz: true` when it's done in class. Leave `quiz` out for homework.

`questions.md` looks like this:

```markdown
## Question 1

What does a map look things up by?

- [ ] The order they were added
- [x] A key

**Why:** A key goes straight to its value.

## Question 2

Can two people have the same id?

**Answer:** no

## Question 3

Write a function that adds up the prices of an order.
```

- Number them 1, 2, 3, with nothing left out. 60 questions at most
- **Multiple choice:** 2 to 8 options, with `[x]` on the right one. With more than one `[x]`, fellows are told to pick all of them. An option can go on in indented lines
- **Yes or no:** `**Answer:** yes` or `**Answer:** no`
- **Code:** only the text here. `tests.json` is the same as for a code problem, with at least three tests. Each language needs a starter, a solution and the name of its function in `tests.json`
- `**Why:**` is optional, on any question, and comes last
- The import stops at a line that looks like a heading, an option, an answer or a why and isn't written like one, such as `Why:` without bold, and at a code block that doesn't close. Fellows would read it otherwise. It says which question, and never what the line says

`pnpm homework:import <folder>` checks all of it and runs the solutions. `examples/homework/spring-2027/week-02` has a made-up quiz and a made-up mixed set. Real questions and answers stay in the private repo.

### Opening and closing a quiz

An instructor opens a quiz on its page under `/admin/homework`, one section at a time, and closes it there. No date and no class opens it. Until then fellows don't see it, not even its name.

- While it's open, fellows can turn it in and keep changing it
- Closing turns in what's saved. After that nothing can change, and it can't open again in that section
- A fellow with nothing saved sees that it's closed, and no questions

### Right answers and scores

`lib/homework/question-keys.ts` is the one reader of the right answers. They're in a table of their own, not in the version that fellows load.

| Who | What | When |
| --- | --- | --- |
| Fellow | How many they got right, which ones, the right answers and why | It's turned in, and closed or past due in every section that has it |
| TA, instructor | Everything, with the solutions of code | Always |

- A several-answers question is right only with all of them and nothing else
- Code isn't in the score, because the platform never runs it. Press **Run tests** next to someone's answer
- Fellows never get the solution of a question with code, or why it works
- The section grid shows the score. It's worked out each time and never saved, so a corrected answer counts at once
- Changing only the right answers makes no new version
- Nothing about a quiz goes to an AI model. A question set has no hints and can't be flagged to share

### Two follow-up questions

Once a fellow turns in a question set that isn't a quiz, the interviewer asks two follow-up questions about the code they wrote (`lib/homework/follow-ups.ts`). They press **Ask me**, or leave it.

- One is about what their code costs, and one about what breaks it. The second picks up on their answer to the first, like the [closing questions](#the-pages) of an interview problem, with the same limits and the same line at the end
- AI gets the questions with code and the code they wrote. It never gets the other questions, what they picked, a solution or a right answer, so it can't hint at any of them
- It gives no fix and no feedback, and never says if the code is right. They aren't graded
- The chat stays in the browser like the others, and nothing in it is shown to staff
- Without AI there are two written questions that fit any function. With no code of their own there are none
- They don't change what's turned in, so they stay open after the due date. A TA or an instructor who looks at the page doesn't see them

## Tours

A tour is homework that shows a fellow around (`kind: TOUR`, `lib/tours`). The folder only has the title and the words on top:

```
---
title: A tour of the platform
week: 1
position: 0
kind: TOUR
tour: platform
---

Four short stops, and then you know your way around.
```

Position `0` puts it before the rest of its week, without changing the other numbers. It's in `examples/homework`, and that file can go into the real homework as it is.

**The platform tour** (`tour: platform`) has four stops, and its steps are in code (`steps.ts`):

| Stop | Done when |
|---|---|
| The profile | They say it's how they want it. No picture is fine |
| The syllabus | They pick when a class is. With too few class dates they only say that they read it. Without a syllabus for their track this stop isn't there |
| A practice problem | They ran the tests, opened the hint and asked the practice interviewer something, in any order. It doesn't have to be right |
| The advancement page | They pick what their own next level asks for |

**The team tour** (`tour: team`) is in Week 2. What's in it goes by the fellow's team (`teamTour()`), and it needs no plan, no sprint that started and no teammate:

| Stop | Done when | Who has it |
|---|---|---|
| Who's on the team | They pick how many people there are | Everyone on a team |
| The sprint | They pick its weeks | Teams that plan here |
| Standup notes | They pick who writes them | Teams that plan here |
| Planning | They pick what a lane is | Teams with the Planning board |
| Sprint recap | They pick which team is on top | Everyone on a team |

- It's only there once they're on a team, and it isn't optional then. Without a team it's never late or missing
- It's due when the rest of its week is. Whoever joined less than three days before that class, or after it, has until the first class that leaves three days (`required.ts`). The team's homework badge doesn't wait for a tour that's due later
- It's done once. On another team it doesn't come back

**Both tours:**

- **The server checks each step** (`saveStep()`) and keeps its name on their submission (`submissions.steps`). The last one turns the tour in. It's due, late and excused like any other homework, and nobody grades it
- **The practice problem is made up and never waits for an AI** (`practice.ts`). The interviewer's answers are written, so it uses none of a fellow's messages or hints for the day. What they type stays in the browser and isn't saved
- **TAs and instructors** see whether every stop is done. On the page itself they can try it, and nothing is saved

## Project pitches and rankings

One item (`kind: PITCH`) where fellows rank what they want to work on, and pitch a project of their own if they like. The rules and the boxes are in `lib/pitches/rules.ts`, the fellow's side in
`lib/pitches/service.ts`, the voting list and the dates in `lib/pitches/list.ts`, what everyone ranked in `lib/pitches/picks.ts`, the draft in `lib/pitches/draft.ts`, and saving one in `lib/pitches/save-teams.ts`.

### The file

```
title: Pitch and rank projects
week: 1
position: 7
kind: PITCH
startsFrom: your-idea
```

`startsFrom` is optional: the folder, without its number, of a `WRITING` item in the same track. What a fellow wrote there is in the box for the problem when they start a pitch.
Once it's out, an import can't change it.
There's no code, no hints and no interviewer. A track has one `PITCH` item a semester, because a section has one voting list.

### How it works

- **Two dates for each section** (`project_dates`), from an instructor on `/teaching/projects`. Pitches close at the first. The item is due at the second, everywhere
  (`dueOf`). Without a row, both are the start of the next class. The server checks them with every save, by the time when it's that save's turn, and nothing can be saved late.
  The homework list and the top of the page say both (`datesInWords()`).
  In **Weeks** and for the next level, a vote counts as missing from the second date on, and not from the class
- **Turned in** with a ranking, or with a pitch for class credit (`isTheirProject()`): then that's their project and there's nothing to rank. The submission has no text, so **Who turned in what** treats it like any other item. Changing that answer or withdrawing takes it back, unless they ranked before (`settle()`)
- **A ranking** (`project_ranks`) is at least four different things from the list, or all of a shorter one (`leastRanked()`), and at most ten. Their own pitch is one to pick like the others
- **The voting list** (`project_choices`) is the instructor's, one for each section, and empty until they fill it or copy another section's.
  A line that someone ranked can be hidden or renamed, and not deleted. It can hold the sizes of its team, and the partners, the repo and the labels that the team's form starts with
  (`LineStarts`). Only whoever changes the list gets those. Copying a list takes all of it but the labels, because each team in a repo needs its own
- **Interview prep, no project** (`PREP`) is on every list, and it's the only choice in the code. It has no row: a place in a ranking says `prep`, and the instructor's description is `prepAbout` on the section.
  When it's someone's first choice, the server doesn't ask for teammates or kinds of work, and doesn't keep them. Next to class credit it's flagged for whoever makes the teams (`creditNeedsProject()`).
  It changes nothing else: who has to do an [Interview Prep Task](#interview-prep-tasks) goes by their team, not by this pick
- **What's on the list for a fellow** is worked out each time (`onTheList()`): interview prep, the lines that aren't hidden, and the pitches of the fellows who are in their section now. So a pitch goes along
  when its writer changes sections, and it's off the list when they're dropped, closed or in no section
- **An instructor can take a pitch off the list** (`offAt`) and put it back, on `/teaching/projects`, with the same rules as hiding a line. The fellows of the section don't get it anymore, nobody can rank it, and a draft or `saveTeams()` won't use it.
  Its writer keeps it and reads on the page that an instructor took it off. For class credit it isn't their project while it's off, so they rank like everyone else, and the homework list asks them to.
  What they turned in stays turned in, because it wasn't them who changed something. The pitch keeps its `updatedAt` too, and `offChangedAt` says when an instructor last took it off or put it back. Someone who withdraws and pitches again has a new pitch, and that one is on the list
- **A pick that's off the list** keeps its place in the ranking. The fellow reads that it's gone, in the homework list too (`pickIsGone()`), and picks another, staff see **Not on the list now**, and the homework still counts
- **A withdrawn pitch** keeps its row without its words. A new one is a new row, so it never gets votes that were for another idea
- **What isn't saved** stays in the browser (`lib/pitches/kept-form.ts`), for each account, up to 30 days or until rankings close, and never goes to the platform by itself. The next homework that opens there deletes what's older (`dropOldForms()`). The form puts it back, unless something newer was saved since: then it asks
- **The line at the top** says what's turned in and until when it can change (`standing()`)
- **Two tabs:** each save names the one it builds on, like homework. An older tab gets a 409
- **Drafting teams** runs in the browser of whoever presses it, with plain code. It costs more the further down someone's list they end up, and the cheapest draft in which every choice has enough people or none wins. A fellow with a pitch for class credit has their place on it before anyone else gets one, unless staff keep them somewhere else. Ties go by a hash of the section and the account, so not by name or by who was first
- **Sizes** come from `usualSizes()` until staff set others (`minPeople`, `maxPeople`, and `prepMin`, `prepMax` on the section)
- **Saving a draft** (`saveTeams()`) is one transaction. It looks at everyone and every choice again, and saves nothing when one of them changed, or when someone in it changed their pitch or their ranking, or a pitch or a line of the list it uses changed, or an instructor took a pitch that one of them wrote or ranked off the list or put it back, since the page was loaded (`asOf`). A draft that isn't saved is nowhere on the server.
  A choice's team from an earlier draft is found by what it was drafted for, so a new name doesn't matter. A new team remembers what it was drafted for, and gets no project from it ([teams.md](teams.md)). When the choice has a partner, the team doesn't start with planning on the platform. The last question before the save names each team that's under its smallest or over its largest size
- **One person at a time:** **Add** on the page with the picks uses `setTeamMember()` ([teams.md](teams.md)), with its rules and its lines in the audit log
- **The audit log** has `project.dates_set` and `project.list_changed`, without any text. Taking a pitch off is in there too, without whose it was. Nobody reads there who pitched or voted

### Who sees it

| | The pitches | Who turned in | The rankings, class credit and how many |
| --- | --- | --- | --- |
| Fellow | of their section | | only their own |
| TA | yes | yes | |
| Instructor of the track | yes | yes | yes |
| Staff of the track | yes, with the votes | | yes |

A pitch's answer about class credit goes with the rankings: no query for fellows or TAs selects it (`PITCH`, `PitchWords`).
The rankings go by `managesTeams()`, so whoever may put people on a team of that track that semester reads them, and nobody else. `/teaching/projects/picks/[id]` is the only page that has them, with who ranked what also on the
instructor's voting list. Why: [the tables](adr/2026-12-29-votes-point-at-pitches-or-list.md), and [ranking and drafting](adr/2026-12-30-ranked-choice-and-drafted-teams.md).

## Who sees what

| | Their own work | Read their section | Read every section of the track | Answer | Publish |
| --- | --- | --- | --- | --- | --- |
| Fellow | yes | | | | |
| TA | | yes | yes | in their section | |
| Instructor | | yes | yes | in every section | yes |

The staff of a track (`web_dev.fellows`, `data_science.fellows`) read the weekly entries of its fellows on their advancement page, and see there how much homework came in on time. They open no other homework.
Teammates see whether each of them is done with this week's homework, and nothing else ([teams.md](teams.md#team-badges)).

**Answer** is excuses with their reasons, and flags to share in class. A TA who stands in for another reads everything else.
TAs and instructors need the account role too, in the section's track ([permissions.md](permissions.md#instructors-and-tas)).

A TA or an instructor who looks after more than one section picks one at the top
of `/homework`. The address keeps it, as `?section=tuesday`.
Someone in more than one cohort sees the newest one, so last year's fellow can be
this year's TA. In a cohort, it's the semester that's running. Links to older work still open for them.

**Alumni, mentors and partners** have no homework: no link in the menu, and a 404 on every
page and route, for their own old work too. It doesn't hold for someone who is also a fellow or staff. When someone's account role changes, this follows
at once. If they're a TA or an instructor they keep that, until their cohort's last day
(`endsOn`, plus a day), or for fall until spring starts. An alum who helps out has both roles.

Anyone else who isn't in a section, platform staff included, reads that on `/homework`, and gets a 404 everywhere else. Staff without a section have no Homework link in the menu, because there's nothing for them there. `lib/homework/access.ts` has
the rules, and every page and route asks it.

**When staff remove an account**, it turns around: its work is for platform staff and nobody
else. It leaves the section grid, the excuses to answer and the list of flagged answers, also for homework of one
section, and the TAs and instructors get a 404. Staff open it from **Closed** on the People page
([auth.md](auth.md#removing-an-account)). It says when something was turned in, but not if that was late, because the
person is in no section anymore. Totals still count it: how many turned something in, and the tokens.

Homework for one section stays with that section, also after a fellow moves
to the other one or leaves. What they turned in or asked to be excused from for that
section only keeps a row in its grid, marked “Not in this section anymore”. A request
that got a no has no cell there, only its line under “Answered”. The rest
of their work goes along to their new section. For someone who isn't in any section,
an instructor can still open that by its link.

**The feed on a fellow's dashboard and private page** (`lib/homework/feed.ts`) has two lists for the
running semester of their newest cohort: what's still to do (assigned, started or past due, the first one due first), and what they
turned in or asked to be excused from, newest first. Homework that isn't open to them yet isn't there, and an Interview Prep Task that's optional for them is there once they turned it in. The same rules decide who
gets it, item by item: the fellow, and the TAs and instructors of their track. For anyone else
`loadHomeworkFeed` gives null and there's no page. The public profile never has it. It has titles, dates, where each one stands and the note on an answer that was
picked for class. It never has the work, a draft, a hint or the reason for a request.
Someone who isn't in any section anymore has no feed.

**A coding session** can be pasted, or picked as a file. `prepareLog` in `lib/homework/ai-log.ts` reads Claude Code's own session files, what its `/export` writes, what
`opencode export` writes, and Codex's files. It keeps what was said, and leaves out what tools did. `/export` breaks lines at 80, so it puts long words
back together. If one of the two lines has a secret, it keeps them apart and hides the words where they meet. The steps for fellows are in `content/docs/self-advocacy.mdx`. Try them again when one of the tools changes its export.

**The agent logs on a fellow's own dashboard** (`components/homework/agent-logs.tsx`) are what their
browser keeps: chats with the interviewer (`kept-chat.ts`) and about drawings (`kept-draw-chat.ts`),
and sessions with a coding agent they added on the entry page (`kept-sessions.ts`). They can read one, copy
a message or all of it, and download it, for example to use in their self-advocacy.

- The page reads the browser's storage under the signed-in account, so another account in the same
  browser doesn't see them. Nothing about them goes to the server, not even which ones there are.
- The server only gives the titles and links of homework in the fellow's own feed
  (`load-agent-logs.ts`). For anyone else it gives null and there's no section, staff included.
- A chat about homework they can't open anymore stays in the list, without its title or a link.
- The storage has no times for chats, so the list doesn't either. Chats a TA or an instructor had
  while looking aren't in it.
- A session is kept when they press “Look it over” or pick its file: only the cleaned text, at most 40,000
  characters, and never what they pasted or picked. What they cut in that box goes from the kept
  copy too. Cleaning can miss a secret, and the page says so.
- Each account keeps its newest 10 sessions, for 30 days after the last change. They can delete one.
- Sessions make room for everything else. When the storage is full, the oldest ones go so that a
  chat or unsaved work fits (`setBeforeSessions`). A new session never pushes anything else out, and
  the page says when the browser didn't keep it.

Only the fellow sees the hints they got, so nobody pays for asking. Platform staff see on the fellow's private page how many they asked for that day, and the hints themselves once the account is removed.
Instructors see how many each problem took, on `/admin/homework`.

The hint notes, the written hints, the `neverSay` lists and the interviewer's
notes are staff only.
`lib/homework/staff-notes.ts` is the only code that reads them, and a test fails
if another file does. The test cases are not secret: they run in the browser.
