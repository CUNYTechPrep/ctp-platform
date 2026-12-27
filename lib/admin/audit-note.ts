// The note on an audit entry: why someone made a change. Some changes need one, and the route says which.
// Pure, for the routes and the windows.

import { z } from "zod";

export const MAX_AUDIT_NOTE = 300;
/** Enough for "Asked to stop", and too much for a dot. */
const MIN_AUDIT_NOTE = 5;

/** Without what nobody can see, like a mark that turns the text around. Line breaks stay. */
// eslint-disable-next-line no-control-regex
const tidy = (text: string) => text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\n{3,}/g, "\n\n").trim();

/** As a route takes it. An empty one is no note. */
export const auditNoteSchema = z.string().max(MAX_AUDIT_NOTE).transform((text) => tidy(text) || undefined).optional();

/** Whether what they typed says enough to go on. One that isn't needed can be left empty. */
export const saysWhy = (text: string | undefined, needed = true): boolean => !needed || tidy(text ?? "").length >= MIN_AUDIT_NOTE;

export const NOTE_NEEDED = "Say why in a few words. It goes in the audit log.";
