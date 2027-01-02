"use client";

import type { StepId, TeamPage } from "@/lib/tours/steps";

import { Done, Pick, PlainLink, Stop, type StopsProps } from "./parts";

/** The team's page, its sprint, standup notes, Planning and the recap. A team only has the ones it has pages for. */
export function TeamStops({ page, looking, busy, over, wrongAt, did }: StopsProps<TeamPage>) {
  const { steps, team, board, people, sprint, writers, lanes, recap, turnedIn } = page;
  // Another team can have more stops than the one they did the tour on. Nothing is asked anymore then.
  const ask = (step: StepId, asks: string, choices: TeamPage["people"], done = "You found it.") =>
    over(step) ? <Done>{done}</Done> : turnedIn && !looking ? null : <Pick asks={asks} choices={choices} busy={looking || busy} wrong={wrongAt(step)} onPick={(answer) => did(step, answer)} />;
  return (
    <>
      {steps.includes("people") && (
        <Stop title="Who's on it" done={over("people")}>
          <p>{team ? `You're on ${team}.` : "Here a fellow sees the name of their team."} Your team has a page with everyone on it, and whether this week&apos;s homework is done. It says done or not yet, and never what&apos;s missing.</p>
          <PlainLink href="/me/team/people">Open your team</PlainLink>
          {ask("people", "How many people are on your team, with you?", people)}
        </Stop>
      )}
      {steps.includes("plan") && sprint && (
        <Stop title="The sprint" done={over("plan")}>
          <p>This page has one sprint at a time: the goal, every issue with who does it, and who&apos;s TPM, DevOps, Security and Platform. Nothing there yet? Then your team gets to plan it.</p>
          <PlainLink href={`/me/team?sprint=${sprint.sprint}`}>{`Open Sprint ${sprint.sprint}`}</PlainLink>
          {ask("plan", `Which weeks are in Sprint ${sprint.sprint}?`, sprint.weeks)}
        </Stop>
      )}
      {steps.includes("standup") && (
        <Stop title="Standup notes" done={over("standup")}>
          <p>Every class has a standup: what you did, what&apos;s next and what&apos;s in the way. Someone writes that down on your team&apos;s Standup page, so the week after you know where you were.</p>
          <PlainLink href="/docs/your-team#standup-notes">Read how the notes work</PlainLink>
          {ask("standup", "Who writes the notes?", writers, "The TPM does. If they aren't in class, anyone can.")}
        </Stop>
      )}
      {steps.includes("brainstorm") && (
        <Stop title="Planning" done={over("brainstorm")}>
          <p>Your team plans each sprint on the Planning tab of its page. Under Work there&apos;s a board to do that together. Ideas go in at the top and become cards, and each card gets a place.</p>
          <PlainLink href={`/me/team/planning/work${board ? `?${new URLSearchParams({ team: board })}` : ""}`}>Open the board</PlainLink>
          {ask("brainstorm", "The columns are weeks. What's a lane?", lanes)}
        </Stop>
      )}
      {steps.includes("recap") && (
        <Stop title="Sprint recap" done={over("recap")}>
          <p>What every team finished together, on one page. We open it in class after a sprint.</p>
          <PlainLink href="/me/teams">Open Sprint recap</PlainLink>
          {ask("recap", "Which team is on top?", recap, "It goes from A to Z, because it isn't a ranking.")}
        </Stop>
      )}
    </>
  );
}
