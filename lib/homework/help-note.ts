/**
 * What a fellow sees when they write that they may be in danger. It takes the
 * place of a reply, and nothing they wrote is saved. HOMEWORK_HELP_CONTACT names
 * a person at CTP, for example "Sam Lee, sam@example.org".
 */
export function helpNote(contact: string | undefined): string {
  return [
    "That sounds really hard, and it matters a lot more than this problem.",
    "You can call or text 988 at any hour to talk with someone. If you're in danger right now, call 911.",
    `${contact ?? "Anyone on the CTP staff"} would want to hear from you too. This chat doesn't tell anyone, so reach out to them yourself.`,
    "The homework can wait.",
  ].join(" ");
}
