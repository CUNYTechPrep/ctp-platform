// What the pages need to know about asking to be excused. No server code.

import type { ExcuseStatus } from "../../generated/prisma/enums";

export const MAX_REASON_CHARS = 500;

/** A fellow's own request for one item. */
export type Excuse = { status: ExcuseStatus; reason: string };

/** What a TA or an instructor answers. */
export type ExcuseToRead = Excuse & { id: string; fellow: string; week: number; title: string; askedAt: string };
