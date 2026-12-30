// Where the syllabus of a track comes from. This is the only place that knows.
//
// The web dev one is in this repo. The repo is public, so anyone can read that file: it has nobody's name in it (docs/class-docs.md).
// A track can also have a document somewhere else. Then the platform only links to it, like this: DATA_SCIENCE: { link: "https://..." }.
// A track that isn't here has none yet, and whoever only reads that one gets no link to the class docs.

import WEB_DEV from "../../content/class-docs/web-dev.md?raw";

import type { TrackName } from "../permissions";
import { readSyllabus, type SyllabusFile } from "./syllabus-file";

type Source = { file: SyllabusFile } | { link: `https://${string}` };
const SOURCES: Partial<Record<TrackName, Source>> = { WEB_DEV: { file: readSyllabus(WEB_DEV) } };

const sourceOf = (track: TrackName): Source | null => SOURCES[track] ?? null;
export const hasSyllabus = (track: TrackName) => sourceOf(track) !== null;
export function fileOf(track: TrackName): SyllabusFile | null {
  const source = sourceOf(track);
  return source && "file" in source ? source.file : null;
}
export function linkOf(track: TrackName): string | null {
  const source = sourceOf(track);
  return source && "link" in source ? source.link : null;
}
/** Whether the menu links to the class docs. Someone without a track gets a page that says what's missing. */
export const inMenu = (tracks: readonly TrackName[]) => tracks.length === 0 || tracks.some(hasSyllabus);
