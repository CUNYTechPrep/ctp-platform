/** What a fellow sees when they write that they may be in danger. It takes the place of a reply, and nothing they wrote is saved. */
export const HELP_NOTE = [
  "That sounds really hard, and it matters a lot more than this problem.",
  "You can call or text 988 at any hour to talk with someone. If you're in danger right now, call 911.",
  "This chat doesn't tell anyone, so tell someone you trust too.",
  "The homework can wait.",
].join(" ");

/** For words that are on a board already, because only the AI noticed. */
export const CARD_HELP_NOTE = [
  "That sounds really hard, and it matters a lot more than this project.",
  "You can call or text 988 at any hour to talk with someone. If you're in danger right now, call 911.",
  "What you wrote is on your team's board, and you can change it or take it off there. Nobody at CTP was told, so tell someone you trust too.",
].join(" ");

/** The same in Brainstorm. It's there for words we know and for what only the AI noticed, so it doesn't say whether the AI got it. */
export const BRAINSTORM_HELP_NOTE = [
  "That sounds really hard, and it matters a lot more than this project.",
  "You can call or text 988 at any hour to talk with someone. If you're in danger right now, call 911.",
  "We didn't save what you wrote and nobody at CTP was told, so tell someone you trust too.",
].join(" ");
