# Web Apps Studio syllabus, spring 2027

The platform doesn't show anything above Week 1. This file is public, so it has no names of speakers, partners, TAs or fellows.
Class dates, homework and sprint numbers come from the platform. A confirmed speaker date gets one line: `- Speaker: Speaker`.

## Week 1: The Undiscovered Codebase

- Link: [Pitching and ranking projects](/docs/project-pitches)
- Link: [Fellow ladder](/class-docs/ladder)

This spring we're an engineering org, CTP Engineering. You're on a team, you're shipping into a real codebase, and somebody is waiting to use what you build. Half of our time goes to advanced web development and half goes to interviews, and those turn out to be the same skill: can you build it, and can you explain it?

You've joined a team with a codebase you didn't write. So first we get you set up, in class: the platform running on your laptop, your own AI key, and Claude Code working. Then I walk you through the code, and we live build a piece of the homework platform together.

### What you'll work on

You work on one thing all semester, for people who are going to use it. That means figuring out what they need, reading code you didn't write, and shipping a little every sprint.

- **The CTP platform:** one app that CTP will actually use. Each team owns a piece of it, and plans it from ideas that CTP staff share. That includes data work, like going from a strange log pattern to the PR that likely caused it, or reviewing PRs before they merge.
- **Enterprise Labs:** a project for a partner company, run with the partner.
- **Your own project:** solo, or with one or two other fellows. The core features we agree on in Week 2 become your requirements. If you stay solo, you're paired with a team for standups and code review.
- **Interview prep:** no project. [Interview prep](/class-docs/interview-prep) says what you do instead.

### How you pick your project

You pick between Week 1 and Week 2, on the platform. It's one piece of your Week 1 homework, so think about it early.

- Got an idea? Pitch it. Your whole section can read it, so it's also how you find a team.
- Rank your choices, at least four. Did you pitch? Your own idea can be one of them. The pitches are there, right next to Enterprise Labs, a platform team, and interview prep with no project. Pick a platform team and I'll put you on one.
- Pitching a project for class credit? Then you don't rank anything. You'll do your project, solo or with a team.
- Your ranking is an ask. I decide the teams, and you'll have yours before your Week 2 class.

### What a class looks like

A typical class is a mix of these:

- A quick standup with your team
- A short introduction to the week's concept, and a quiz on it. It's a check on what stuck, not a grade
- Live coding, with you giving the prompts
- Code review, sometimes a teammate's PR and sometimes one an AI wrote
- Project time with your team

Some weeks change shape. In interview weeks we go back over homework together, when we have a guest they take the place of live coding, and in the middle of each sprint teams demo the last one to each other.

Topics can shift as we learn what your projects need.

### How live coding works

I drive, with Claude Duet, and you give the prompts out loud. I'll give you feedback on them as we go. Stop me when something doesn't make sense.

In Weeks 1 and 2 we build pieces of the homework platform. From Week 3 on, I choose what we build, and it comes from real work: something the platform's Core needs next, or something your teams are building. So it won't always match the week's topic, and Tuesday and Friday might build different things. That's fine.

Got something you want built live? When your team plans its sprint, you can give me an issue for live coding. What we don't get to goes back to your team's [Backlog](/docs/your-team#the-backlog).

### Working with AI

Use it. Also, know when to put it down. AI is a lever, and a lever multiplies whatever understanding you bring to it, zero included. AI can write the code. Deciding what's worth building, and whether it's right, is your job. And no AI-generated code gets merged unread. You own every line in your PR, whoever typed it.

[Your AI](/me/ai) shows what's left on your key. Any setup you already like is fine for your own work.

### Showing up

Classes are recorded, but code review, homework reviews and project time only work if you're there. If life happens, Slack your TA [2 business days before class](/docs/absences), and tell your team.

Stuck for 15 minutes? Ask. Your section channel first, then your TA, then office hours. To grow the fastest you have to ask for help, and that's as true at a job as it is here.

## Week 2: Project Teams and Getting Started

- Date: Friday, February 12: CUNY is closed, so there's no class
- Link: [Your team](/docs/your-team)

Your team is set before class starts, so we get right to work.

- Every team writes its first issues and plans its first sprint, which starts this week.
- Your team lists the features it wants to build, one GitHub issue each. The ones for this sprint get the week they're due as their milestone, and the rest wait in your [Backlog](/docs/your-team#the-backlog).
- On a platform team, you pick who's TPM, DevOps, Security and Platform this sprint. Every role needs someone before the sprint starts. The roles go on your team's page on the platform.
- On an Enterprise Labs team, you don't have those four roles, and your partner decides how you plan the work. That doesn't change how you move up the ladder.
- Building your own project? You and I agree on its core features this week.
- There's a baseline quiz, so that in Week 12 you can see how far you've moved.

Start in class, finish by the end of the week. From here on your team writes its own issues, as bugs, features and changes come up.

### The four roles

Platform teams rotate them every sprint, and everybody gets a turn:

- **TPM:** turns staff ideas into issues with the team, runs the standups, and leaves a handoff note. It's extra work, so look at your calendar before you pick.
- **DevOps:** keeps CI green and deploys going out.
- **Security:** reviews the team's PRs for secrets and access rules.
- **Platform:** keeps your team in step with Core, the shared code, and gets its components into the shared UI kit.

### How sprints work

We work in two-week sprints, starting this week, and the class that ends one sprint starts the next: a retro on the one that just ended, then planning the next one. The last sprint ends differently: you demo it in Week 12, its retro is part of that week's homework, and the final demos are in Week 13.

In the middle there's a quick standup check-in, and teams demo the sprint before. We split into three groups and demo to each other, one feature and one bug, live, about three minutes a team. No slides, and a different person presents each time.

There's a second standup midweek, in Slack: three lines on what's done, what's next, and what's blocked.

## Week 3: Review of the Weeks 1 and 2 Coding Problems

We go back over the coding problems you've already done: two pointers, sliding window and hash maps. If I flagged your solution, you share it and talk us through it. Getting the answer is half of it, saying how you got there is the other half. Then a show and tell, so you get practice presenting before the real demos.

## Week 4: Review of the Weeks 1 to 3 Design Exercises

Same idea, this time with your requirements, your schema and your API. What would you build first, and what breaks when more people show up? A retro, then planning.

## Week 5: Access Control

Fall answered "who are you?" This answers "what are you allowed to do?" Roles, ownership and sharing. Then the first sprint demos.

## Week 6: Production Databases

What changes when the data belongs to real people? I'll show you how to change the schema of a live database safely. Then I'll restore from a backup, because a backup you haven't restored is a rumor. The career coaches join us for offer negotiation. A retro, then planning, and your first shot at a promotion.

## Week 7: Review of the Weeks 3 to 6 Coding Problems

Stacks, Big O and graphs. How would you spot the same pattern in a problem you've never seen? Then demos.

## Week 8: Review of the Weeks 4 to 7 Design Exercises

- Note (Tuesday): Next week, on March 30, we have class, and CUNY runs a Monday schedule that day. If that's a conflict, tell me early.

Four different apps, so which decisions keep coming back? A retro, then planning.

## Week 9: Performance and Optimization

Measure first, find the one bottleneck, fix it, measure again. That works on a slow query, a busy server and a heavy page load. Then demos.

## Week 10: Event-Driven Systems

Scheduled work, webhooks, jobs that kick off other jobs, live updates pushed to the browser. So what do you do when step three of five fails? A retro, then planning.

## Week 11: First Week on the Job

- Date: Monday, April 19 to Friday, April 30: spring break, no CTP class and no homework

The career coaches are back, this time for what happens after you say yes to the offer. Then demos.

## Week 12: Container Orchestration

What runs your app when there's more than one copy of it? Scheduling, health checks, restarts, rolling updates and scaling. Then demos, and the end assessment quiz.

This week's homework includes a project retro: a few questions in the end of semester survey.

## Week 13: Final Demos

Your project, or your last Interview Prep Task if you don't have a project, live. We split into smaller groups and demo to each other. Then the last promotions of the spring. Then graduation!

## Homework guide

Homework is its own thing, separate from your project. It's due every week, before your next class, and you do it [on the platform](/homework).

### Every week

- **Two interview problems:** we give you part of a solution, you fill in the rest, in TypeScript or Python.
- **One design exercise:** one piece of a system design. Weeks 4 and 8 are full problems.
- **Your weekly entry:** one claim for each dimension of the ladder. The [Fellow ladder](/class-docs/ladder) covers what goes in it.
- **Interview Prep Tasks:** one a sprint from Week 3. [Interview prep](/class-docs/interview-prep) says who has to do them.
- **Fireside chats:** when the other section has one, watch the recording.
- **Project retro:** in Week 12 only, a few questions in the end of semester survey.

### When you're stuck

Talk it through with the AI interviewer, like you would in a real interview. It doesn't give you feedback on your work, that comes from us, and you're not being graded by AI. The AI help [has limits](/docs/ai-limits).

Want feedback on how you're working with an agent? Paste a session into your weekly entry and ask which turns are worth using. It's opt-in, and we only collect prompts you provide for ladder promotions.

### Can't do one?

For every piece of homework you've got two choices: turn it in, or [ask for it to be excused](/docs/being-excused) and say why. Only your TA and your track's instructors can read your reason.

## Fellow ladder

A career ladder is how many engineering teams define growth. Each rung is a level, like junior, mid or senior, and it spells out what's expected of you there. So you can see where you are, what the next level looks like, and what to work on to get there, without having to guess. Some companies publish theirs, so go read a few: [Dropbox](https://dropbox.github.io/dbx-career-framework), [GitLab](https://handbook.gitlab.com/handbook/engineering/careers/matrix/) and [Artsy](https://www.github.com/artsy/README/blob/main/careers/ladder.md), or [swyx's list of public ladders](https://swyx.io/career-ladders).

Ours is modeled on the ones you'll find on the job. Everyone starts the spring at FE1:

- **FE1, Building Foundations:** you're learning the tools with regular guidance.
- **FE2, Contributing:** you ship working features with some help. That's on track for most of the program.
- **FE3, Independent:** you own features from start to finish. This is where we're aiming for everyone to land.
- **FE4, Force Multiplier:** you make the people around you better. It's rare by design.

You have one level, and it covers four dimensions: Agents, Execution, Ownership and Collaboration. You'll probably grow faster in some than others, and you move up once you're there in all four. [What each level asks for](/docs/levels) has the details.

It's the same ladder on every track: a team, your own project or interview prep. The levels don't change, only the work you link does.

### How you move up

- **Every week:** one claim for each dimension in your weekly entry, each with something that shows it and a sentence or two on why it's strong. Nothing strong to claim in a dimension yet? Say what you did and what's next.
- **After each sprint demo:** I read your entries and promote you when the evidence is there. My feedback tells you which dimensions have moved and where you still need work. Week 13 is the last call.
- **Once you move up, the level is yours.** If a sprint goes by without an accepted claim, your TA or I will check in. Your next move up doesn't wait for that.
- **Your grade:** your level is your grade for the spring, and you choose whether to share it on your CTP profile.

### Before you can move up

These aren't scores. Each one is met or excused:

- **Homework and weekly entries:** all turned in. One or two late in the last two sprints is fine. With three or more, a promotion waits until the next sprint.
- **Attendance:** you're in class. Can't make it? Follow [CTP's rules for absences](/docs/absences). An unexcused absence means no promotion after that sprint's demo. The next sprint is a fresh start.
- **Cameras:** on when we're remote. Can't have yours on? Ask your TA to excuse you, and you don't have to share anything private to do it.

### What to link in your entries

- **Agents:** a few turns from your agent log where your judgment shows. You caught its mistake, tightened a vague prompt, or turned it off and wrote it yourself. Prompts you gave in a class live build work too, if you want to use them. Say your name before each prompt, so the transcript shows it's yours.
- **Execution:** a PR with the issue it closes. On interview prep, an Interview Prep Task that meets every requirement, or a solved problem with its tests. A quiz result can back up a claim, but it can't be the whole claim.
- **Ownership:** issues you broke down, a deploy you shipped, a fix nobody assigned, or a slip you flagged early. Forward progress counts here, and asking for help is progress. Being quietly stuck isn't.
- **Collaboration:** a review that caught a bug, or a decision you wrote up. Kudos are one way to support a claim at FE4, where people come to you for input. They don't count toward FE2 or FE3.

Give at least one kudos a sprint, and as many as you want. Put it in your weekly entry, and fill in the blanks: "[Name] helped me with ___, and now ___." If no one helped you that sprint, say so there, and we'll check in.

### No AI is grading you

The interviewer, the hints and any AI feedback are there for practice. A person reads your entries and makes the call.

### Badges

You get a level badge when I confirm your move after a sprint's demo. Platform teams can earn [role badges](/docs/your-team#role-badges) too, for TPM, DevOps, Security and Platform. Enterprise Labs teams don't have them, but the levels are the same for everyone.

Showing them is your call. They stay off your profile until you turn them on. I'll ask before I give you a shout-out.

The work leaves a trail in GitHub and Slack whether you point at it or not. Point at it anyway.

## Interview prep

We don't save it for the end. You solve problems every week, and four times this semester, in Weeks 3, 4, 7 and 8, we go back over them together, sharing solutions and talking through the why. An interview is a design conversation with somebody new, so we practice having it.

The AI interviewer on the platform is for that too. You can [talk a problem through with it](/docs/interview-problems#the-interviewer), like you would in a real interview.

### Interview Prep Tasks

One a sprint from Week 3. You solve each one with an agent, in its own small codebase: a bug to fix, a feature to add.

Everyone can see them. You only have to do them if you're on the team without a project. How they work is under [Interview Prep Tasks](/docs/homework#interview-prep-tasks).

### If you don't have a project

Interview prep is a track of its own, with the same ladder as everyone else. Alongside your interview problems and system design prompts, you do the Interview Prep Tasks, and in Week 13 you demo your last one.
