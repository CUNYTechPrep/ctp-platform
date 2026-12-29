import { notFound } from "next/navigation";

import type { Part } from "@/lib/class-docs/parts";
import { loadForEditor } from "@/lib/class-docs/service";
import type { Search } from "@/lib/homework/page-access";
import { inPlace, type DocsPlace } from "@/lib/class-docs/access";

import { aboutTrack } from "./docs-frame";
import { withClassDocs } from "./open-docs";

const canEdit = ({ mayEdit }: DocsPlace) => mayEdit;

/** What the editor of a week or a page starts with, for an instructor of its track. Nobody else has that page. */
export const openEditor = (path: string, search: Search, part: Part, back: string) =>
  withClassDocs(
    path,
    search,
    async ({ place, places, viewer }, db) => {
      if (!place) notFound();
      const loaded = (await loadForEditor(db, viewer, place, part)) ?? notFound();
      const of = { semesterId: place.semesterId, track: place.track };
      return {
        ...loaded,
        // So another week or track never starts with the words of this one.
        key: `${of.semesterId} ${of.track} ${part.kind} ${part.week}`,
        of,
        part,
        about: `${aboutTrack(place)}${part.kind === "WEEK" ? " Every section of the track gets the same text." : ""}`,
        backHref: `${back}${inPlace(places, place, part.week)}`,
      };
    },
    canEdit,
  );
