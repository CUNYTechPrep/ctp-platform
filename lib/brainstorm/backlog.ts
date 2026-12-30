// A team has one Backlog, whichever sprint they plan. Its issues come from GitHub. A new card is kept with one sprint's board, and each of the
// team's boards shows it. The board that changes next takes it over (service.ts). Pure.

import { draftKey, type Board, type Draft } from "./board";

export type Shelf = { sprint: number; board: Board; /** The sprint is over, so nobody can change this board anymore. */ over: boolean };

/** New cards in the Backlog of a board. One that's tied to a new card with a week stays with it, until GitHub has that one. */
function movable({ board, over }: Shelf): Draft[] {
  let some = board.drafts.filter(({ place }) => place === "backlog");
  if (over) return some;
  for (;;) {
    const goes = new Set(some.map(draftKey));
    const stays = new Set(board.drafts.map(draftKey).filter((key) => !goes.has(key)));
    const wanted = new Set([...board.drafts.filter((one) => stays.has(draftKey(one))), ...Object.values(board.changes)].flatMap(({ blockedBy = [] }) => blockedBy));
    const left = some.filter((one) => !wanted.has(draftKey(one)) && !one.blockedBy.some((by) => stays.has(by)));
    if (left.length === some.length) return left;
    some = left;
  }
}

/** A board with the Backlog of the team's others, and what stays on those that gave something. */
export function withBacklog(own: Board, others: readonly Shelf[]): { board: Board; gave: { sprint: number; board: Board }[] } {
  let board = own;
  const gave: { sprint: number; board: Board }[] = [];
  for (const other of others) {
    const cards = movable(other).filter((card) => !board.drafts.some(({ id }) => id === card.id));
    if (cards.length === 0) continue;
    board = { ...board, drafts: [...board.drafts, ...cards] };
    gave.push({ sprint: other.sprint, board: { ...other.board, drafts: other.board.drafts.filter((card) => !cards.includes(card)) } });
  }
  return { board, gave };
}
