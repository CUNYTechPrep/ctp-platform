"use client";

import { useEffect, useState, type ReactNode } from "react";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { dropOldWork } from "@/lib/homework/kept-work";
import { dropOldForms, formKey, voteBoxes, type VoteBoxes } from "@/lib/pitches/kept-form";
import { isTheirProject, pickIsGone, picksProblem, type Picked, type PitchPage } from "@/lib/pitches/rules";
import { standing, type Has } from "@/lib/pitches/standing";
import { isAStep, optionsOf, type Along, type Flow, type Option } from "@/lib/pitches/steps";

import { useKeptForm } from "./use-kept-form";

/** What each step gets from the server. */
export type StepProps = {
  flow: Flow;
  /** The title of the homework. */
  title: string;
  itemId: string;
  userId: string;
  /** As it was when the page opened. */
  first: PitchPage;
  /** Until when, in words, by the time of the server. */
  dates: { both: string; votes: string };
  /** The week it's in, on the page with all of the homework. */
  weekHref: string;
  /** They asked to be excused, or are. */
  excused: boolean;
  /** A TA or an instructor, who has nothing of their own here. */
  looking?: boolean;
};

/** What the page shows, and what the server had last. */
export type Shown = PitchPage & { has: Has };
export const hasOf = ({ own, vote }: PitchPage): Has => ({ pitch: own !== null, theirs: isTheirProject(own), vote: vote !== null });

export type Ranking = {
  page: Shown;
  setPage: (page: Shown) => void;
  options: Option[];
  list: Picked[];
  /** What they filled in so far, on any of the steps. */
  draft: VoteBoxes;
  change: (some: Partial<VoteBoxes>) => void;
  /** After the platform has it. */
  isSaved: (sent: VoteBoxes) => void;
  /** Something in it isn't on the platform yet. */
  dirty: boolean;
  /** About what this browser still had. */
  kept: ReactNode;
  /** This browser was asked what it still had. */
  looked: boolean;
  /** They can rank here: votes are open, and they didn't pitch for class credit. It stays that way for as long as the page is open. */
  open: boolean;
  along: Along;
  /** What's turned in, and until when it can change. */
  stands: string;
};

/**
 * A fellow's ranking, the same on every step. A ranking can only be saved together with its questions, so between the steps it's in
 * this browser, the way typed text is, and it goes to the platform once, from the last step.
 */
export function useRanking({ flow, itemId, userId, first, excused, looking = false }: StepProps): Ranking {
  const [page, setPage] = useState<Shown>(() => ({ ...first, has: hasOf(first) }));
  /** A newer `first` doesn't take away what they're writing. */
  const [opened] = useState(first.votes.open);
  const { vote, has } = page;
  const [saved, setSaved] = useState<VoteBoxes>(() => (vote ? { picks: vote.picks, reason: vote.reason, work: vote.work, credit: vote.credit } : { picks: [], reason: "", work: [], credit: null }));
  const [draft, setDraft] = useState(saved);
  const open = !looking && !has.theirs && opened;

  const { box: kept, looked } = useKeptForm<VoteBoxes>({
    name: formKey(userId, itemId, "vote"),
    until: first.votes.until,
    schema: voteBoxes,
    saved,
    now: draft,
    from: vote?.updatedAt ?? null,
    use: setDraft,
    on: open,
    isBack: (when) => (vote ? `You changed your ranking on ${when}. It isn't saved yet.` : `You filled this in on ${when}. It isn't turned in yet.`),
  });
  useEffect(() => {
    try {
      dropOldWork(localStorage, new Date());
      dropOldForms(localStorage, new Date(), { userId, itemId, open: first.votes.open });
    } catch {
      // The browser doesn't let us look.
    }
  }, [userId, itemId, first.votes.open]);

  const dirty = open && JSON.stringify(draft) !== JSON.stringify(saved);
  useAskBeforeLeaving(() => dirty, vote ? "Your ranking has changes that aren't saved. Leave anyway?" : "Your ranking isn't turned in yet. Leave anyway?", (to) => isAStep(flow, to));

  const options = optionsOf(page);
  const list = options.map(({ key }) => key);
  return {
    page,
    setPage,
    options,
    list,
    draft,
    change: (some) => setDraft((before) => ({ ...before, ...some })),
    isSaved: (sent) => {
      setSaved(sent);
      setDraft(sent);
    },
    dirty,
    kept,
    looked,
    open,
    along: { ranks: !looking && !has.theirs && (opened || has.vote), ranked: !opened || picksProblem(draft.picks, list) === null, turnedIn: has.vote && !has.theirs, looking },
    stands: standing(page, has, { gone: vote !== null && pickIsGone(vote.picks, list), excused }),
  };
}
