# The syllabus and class docs

`/syllabus` is the syllabus of a track in one semester. `/class-docs` has its class docs: the homework guide, the fellow ladder and
interview prep. Each has its own entry in the menu, and a fellow's dashboard shows both. They're pages of one file, with one set of
rules for who reads what. Next to them are [Help and Docs](help-pages.md).
Why it's one Markdown file: [the record](adr/2026-12-29-syllabus-is-one-markdown-file.md).

**This repo is public, and the syllabus in it is the real one.** Anyone can read `content/class-docs/web-dev.md` on GitHub, also a week that's still a draft on the platform. So these never go in it:

- Names of speakers, partners, TAs or fellows. A speaker whose date is confirmed is `- Speaker: Speaker`
- Rooms, and links to recordings
- Homework problems, hints and solutions

## The file

One Markdown file for a track. It has no components and no code, so it's fine to read as it is. The names below are made up.

```md
## Week 3: Planning a lemonade stand

- Speaker: Wren Sample
- Speaker (Tuesday): Ollie Madeup
- Date: Monday, February 22, your idea is due
- Link: [Slides](https://example.com/slides)

Everything after these lines is the text of the week.
```

- **Lines under a heading:** `Speaker`, `Note`, `Date`, `Link` and `Draft`. `Speaker` and `Note` can be for one section, by the first word of its name. A short day, like `Tue`, works too. Then the section doesn't get everyone's speakers or notes
- **Other pages:** `## Homework guide`, `## Fellow ladder` and `## Interview prep`
- **Above the first of those** is for whoever edits the file. The platform doesn't show it
- **Leave out** class dates, homework and sprints. The platform has them
- **A mistake** never takes the page down. Instructors see the line's number and what's wrong
- **When it isn't sure, less shows.** Another week could come out with this one otherwise. So a heading it can't read ends the week before it, and nobody sees what's under it. A code
  block or a comment without an end hides the rest of the file. A code block with the heading of a week in it was most likely left open, so it's hidden too, up to the next heading
- **A draft** is any line with the word "draft" in the first list under the heading. `- Draft` is the way to write it, and instructors get a message about the others

`lib/class-docs/syllabus-file.ts` reads it, and `lib/class-docs/files.ts` is the only place that knows where it comes from. Everywhere the platform runs, it's the same file.

## A track without a file

- **A link instead:** a track can have one `https://` link to a document somewhere else, in `files.ts`. Then `/syllabus` and the dashboard link to it, and there are no class docs for that track
- **Neither, like data science now:** someone who only reads that track gets no link to either. With the address of a page they read that there's no syllabus for their track yet

## The pages

| Page | What it is |
| --- | --- |
| `/syllabus` | The syllabus. Opens on this week. `?week=`, `?section=` and `?semester=` pick another one |
| `/class-docs/homework-guide`, `/ladder`, `/interview-prep` | One text each, empty until it's in the file |
| `/syllabus/show` | The syllabus on a screen in class |

The syllabus was at `/class-docs` and `/class-docs/show` until January 2027. Those lead to where it is now, with the same week and section.

**On a fellow's dashboard** (`lib/class-docs/own-classes.ts`): the title of this week, when the next class is, and the class docs that are
written. It's under what's due. Someone who's a fellow in both tracks has one for each. Nobody else has it, and a draft never shows there.

## Who sees what

The rules are in `lib/class-docs/access.ts`. Every page asks there.

| | Reads | Drafts, and what's wrong in the file | View for class |
| --- | --- | --- | --- |
| Fellow | Their own section, with what they turned in | no | no |
| TA | Every section of their track | no | yes |
| Instructor | Every section of their track, also in a semester of theirs that's coming | yes | yes |
| Staff of the track (`web_dev.fellows`, `data_science.fellows`) | What isn't a draft. No homework titles, because homework isn't theirs to open | no | no |
| Someone whose only track has no syllabus yet | A line that says so | no | no |
| Fellow without a section, or who was dropped | A line that says why it's empty | no | no |
| Staff without a track | The same line | no | no |
| Mentor, alumni, recruiter, partner, guest | Not found | no | no |

- **Two sections:** a fellow who's in both tracks, or is a TA in the other one, picks between them on the syllabus. The class docs are the same for a whole track, so there they pick a track. Their own opens first. Homework shows for the section that the homework pages show
- **A semester that's over** stays readable for as long as the homework pages show it
- **A page never says that there's a draft** to someone who can't see it. It says that nothing is written yet

## The line

`lib/class-docs/line.ts` makes it from the section's own classes. This week is the same as on the homework pages: the last class that
started. In the view for class it's already the next one from an hour before, like attendance. Over a break the class stays where it was, and the
line shows how many weeks are off. Before the first class and after the semester nobody is "here".

## The view for class

Everyone in the room reads it. So `loadClassHomework` reads nobody's work, and leaves out what not everyone has to do: Interview Prep Tasks, and
a Part 2, which isn't open to everyone. The page has no menu and no name of who's signed in: `data-plain-screen` on a page tells `app/layout.tsx` to leave
those out. Never add anything about one fellow to it.
