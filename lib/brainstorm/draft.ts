// What's worth a look on a new card, and GitHub's own form with the card in it. Advice only: nothing here stops anyone. Pure.

import { INSTRUCTOR, LIVE } from "../team-plan/live";
import { sizeLabel } from "../team-plan/sizes";
import { mostAlike, wordsOf } from "./alike";
import { spotOf, type Card, type CardLink } from "./board";

/** One line for each thing it says has to be true. */
const parts = (done: string) => done.split(/\n|(?<=[.;])\s+/).filter((part) => wordsOf(part).size > 0);
const MOST_PARTS = 5;

export type Advice = { text: string; /** One that looks the same. */ like?: CardLink };
/** What to look at, and nothing when it's fine. */
export function adviceOn({ key, title, text }: Pick<Card, "key" | "title" | "text">, others: readonly CardLink[]): Advice[] {
  const same = mostAlike(title, others.filter((one) => one.key !== key));
  return [
    ...(wordsOf(text).size < 3 ? [{ text: "Say what's true when it's done, so anyone can check it." }] : []),
    ...(parts(text).length > MOST_PARTS ? [{ text: `It has more than ${MOST_PARTS} things to do. Can you split it?` }] : / and /i.test(title) ? [{ text: "Its title has \"and\" in it. Are these two features?" }] : []),
    ...(same ? [{ text: "There's one like it already:", like: same }] : []),
  ];
}

const nameOf = (url: string) => url.replace(/^https:\/\/github\.com\//, "").replace(/\/issues\/(\d+)$/, "#$1");

/** The text of the issue. One that isn't on GitHub yet has no number, so it goes by its title. */
export function issueBody({ text, blockedBy }: Pick<Card, "text" | "blockedBy">): string {
  return [text && `## Done when\n\n${text}`, blockedBy.length > 0 && `Blocked by ${blockedBy.map(({ url, title }) => (url ? nameOf(url) : `"${title}"`)).join(", ")}`].filter(Boolean).join("\n\n");
}
/** GitHub's form for a new issue, filled in. Nothing is sent until someone presses the button there. */
export function formUrl(repoUrl: string, card: Pick<Card, "title" | "text" | "blockedBy" | "type" | "size" | "place">, own: readonly string[]): string {
  const labels = [card.type, card.size && sizeLabel(card.size), spotOf(card.place)?.member === INSTRUCTOR && LIVE, ...own].filter(Boolean);
  const fields = new URLSearchParams({ title: card.title, body: issueBody(card), ...(labels.length > 0 && { labels: labels.join(",") }), ...(card.place && card.place !== "backlog" && { milestone: `Week ${card.place.week}` }) });
  return `${repoUrl.replace(/\/+$/, "")}/issues/new?${fields}`;
}
