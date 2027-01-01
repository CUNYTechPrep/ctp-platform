/**
 * Where the help icon next to an action goes: the page of the help and the part of it, by its heading. The name is said to a screen reader,
 * after "Help with". lib/docs/help-for.test.ts checks that each part exists and that something links to it.
 */
export const HELP_FOR = {
  "turning in homework": "homework#turning-it-in",
  "your weekly entry": "self-advocacy#what-to-write",
  "adding a coding session": "self-advocacy#adding-a-coding-session",
  "asking to be excused": "being-excused#asking",
  "asking about a class": "class-attendance#asking-afterwards",
  "writing a pitch": "project-pitches#writing-a-pitch",
  "ranking projects": "project-pitches#ranking",
  "picking work": "your-team#picking-the-work",
  "picking roles": "your-team#who-has-which-role",
  "starting a sprint": "your-team#your-teams-plan",
  "finishing a sprint": "your-team#finishing-a-sprint",
  "the issues of a sprint": "your-team#the-issues-of-a-sprint",
  "your milestone": "your-team#your-milestone",
  "making a key": "token-use#your-keys",
  "keys for a team": "token-use#your-teams-keys",
  "keys for a partner's project": "token-use#keys-for-a-partners-project",
  "confirming a class": "marking-attendance#marking-a-class",
  "publishing homework": "publishing-homework#when-it-goes-out",
  "opening a quiz": "publishing-homework#quizzes",
  "drafting teams": "placing-teams#drafting-teams",
  "putting people on teams": "placing-teams#adding-one-person-at-a-time",
  "reviewing a promotion": "giving-badges#whos-ready-to-review",
  "what counts for a level": "giving-badges#saying-what-counts",
  "inviting people": "inviting-people#one-person",
  "finishing a cohort": "cohorts#finishing-a-cohort",
  "keys that staff make": "tokens#keys",
  "the models someone may use": "tokens#which-models-someone-may-use",
  "your monthly limit": "partner-account#set-your-limit",
  "connecting a key": "partner-account#connect-a-key-of-your-own",
  "picking models": "partner-account#pick-the-models",
} as const;

export type HelpWith = keyof typeof HELP_FOR;
