// Reads who is in which track from a CSV file, in the browser. Staff see what was found, and nothing is saved
// before they press the button. Pure.

import { readCsvRows } from "../invitations/csv";
import { isSignInEmail, normalizeEmailInput } from "../invitations/schema";
import { TRACK_LABELS, TRACKS, type TrackName } from "../permissions";

type Person = { id: string; email: string };
export type TrackFile = {
  /** Who gets which track. */
  tracks: Record<TrackName, string[]>;
  /** Lines that change nothing, with why. */
  skipped: { line: number; text: string; why: string }[];
};

const plain = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "");
/** "Web dev", "WEB_DEV" and "Web Development" are all the same one. */
const WORDS: Record<TrackName, string[]> = { WEB_DEV: ["webdev", "webdevelopment", "web", "wd"], DATA_SCIENCE: ["datascience", "data", "ds"] };
const trackCalled = (text: string) => TRACKS.find((track) => WORDS[track].includes(plain(text)));

/** Only for people in `undecided`, and only for the tracks in `mine`. */
export function readTrackFile(text: string, undecided: readonly Person[], mine: readonly TrackName[]): TrackFile | { error: string } {
  const [first, ...rows] = readCsvRows(text);
  if (!first) return { error: "This file is empty." };
  const at = (heading: RegExp) => first.cells.findIndex((cell) => heading.test(cell));
  const [email, track] = [at(/^e-?mail(\s+address)?$/i), at(/^((spring|fall)\s+)?track$/i)];
  if (email < 0 || track < 0) return { error: "The file needs a column called Email and one called Track." };

  const byEmail = new Map(undecided.map((person) => [person.email.toLowerCase(), person.id]));
  const picked = new Map<string, TrackName>();
  /** Someone who's in it twice, with two tracks. */
  const unclear = new Set<string>();
  const skipped: TrackFile["skipped"] = [];
  for (const { line, cells } of rows) {
    const address = normalizeEmailInput(cells[email] ?? "") ?? "";
    const skip = (why: string) => skipped.push({ line, text: cells[email] || "No email", why });
    const id = byEmail.get(address);
    const to = trackCalled(cells[track] ?? "");
    if (!isSignInEmail(address)) skip("That isn't an email address");
    else if (!cells[track]) skip("No track there yet");
    else if (!to) skip(`We don't know the track “${cells[track]}”`);
    else if (!id) skip("They aren't on this list");
    else if (!mine.includes(to)) skip(`Only the staff of ${TRACK_LABELS[to]} can do this`);
    else if (unclear.has(id) || (picked.has(id) && picked.get(id) !== to)) {
      unclear.add(id);
      picked.delete(id);
      skip("They're in the file with two tracks");
    } else picked.set(id, to);
  }
  const of = (one: TrackName) => [...picked].flatMap(([id, to]) => (to === one ? [id] : []));
  return { tracks: { WEB_DEV: of("WEB_DEV"), DATA_SCIENCE: of("DATA_SCIENCE") }, skipped };
}
