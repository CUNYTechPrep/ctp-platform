// Where the syllabus of a track comes from. This is the only place that knows.
//
// This repo is public, so the only file in it is made up, and only your own computer, previews and staging show it. Where the
// real one lives isn't decided yet (docs/class-docs.md). Until then production says that nothing is written.

import WEB_DEV from "../../examples/class-docs/web-dev.md?raw";

import { onThisComputer } from "../auth/local-sign-in";
import { readRuntimeEnv, type RuntimeEnv } from "../env";
import type { TrackName } from "../permissions";
import { isSample } from "../staging/samples";
import { readSyllabus, type SyllabusFile } from "./syllabus-file";

const EMPTY: SyllabusFile = { weeks: [], pages: [], problems: [] };
const MADE_UP: Partial<Record<TrackName, SyllabusFile>> = { WEB_DEV: readSyllabus(WEB_DEV) };

export const fileFor = (track: TrackName, env: RuntimeEnv): SyllabusFile => ((isSample(env) || onThisComputer(env)) && MADE_UP[track]) || EMPTY;
export const loadFile = async (track: TrackName): Promise<SyllabusFile> => fileFor(track, await readRuntimeEnv());
