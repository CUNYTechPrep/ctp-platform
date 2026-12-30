import { BookOpen, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/ctp/empty-state";
import { MenuFrame } from "@/components/ctp/menu-frame";
import { PageHeader } from "@/components/ctp/page-header";
import { DocsSwitch } from "@/components/docs/docs-switch";
import { FilterLinks } from "@/components/homework/filter-links";
import { Button } from "@/components/ui/button";
import { inPlace, type DocsPlace } from "@/lib/class-docs/access";
import { CLASS_PAGES, SYLLABUS } from "@/lib/class-docs/parts";
import type { DocSet } from "@/lib/docs/sets";
import { TRACK_LABELS, type TrackName } from "@/lib/permissions";

export type Picks = { label: string; options: { href: string; text: string; current: boolean }[] }[];

/** What someone can pick on `path`: a semester, and a section or, for a page that's the same in all of them, a track. Nothing for a fellow, who has one section. */
export function picksOf(path: string, places: readonly DocsPlace[], place: DocsPlace, { week = null, byTrack = false }: { week?: number | null; byTrack?: boolean } = {}): Picks {
  const firstOfEach = (all: readonly DocsPlace[], key: "semesterId" | "track") => all.filter((one, at) => all.findIndex((other) => other[key] === one[key]) === at);
  const semesters = firstOfEach(places, "semesterId");
  const sections = places.filter(({ semesterId }) => semesterId === place.semesterId);
  const tracks = firstOfEach(sections, "track");
  const nameOf = ({ sectionName, track }: DocsPlace) => (byTrack ? TRACK_LABELS[track] : tracks.length > 1 ? `${sectionName}, ${TRACK_LABELS[track]}` : sectionName);
  const options = byTrack ? tracks : sections;
  return [
    ...(semesters.length > 1 ? [{ label: "Semester", options: semesters.map((one) => ({ href: `${path}${inPlace(places, one)}`, text: one.semesterName, current: one.semesterId === place.semesterId })) }] : []),
    ...(options.length > 1 ? [{ label: byTrack ? "Track" : "Section", options: options.map((one) => ({ href: `${path}${inPlace(places, one, week)}`, text: nameOf(one), current: byTrack ? one.track === place.track : one.sectionId === place.sectionId })) }] : []),
  ];
}

export const aboutTrack = ({ track, semesterName }: Pick<DocsPlace, "track" | "semesterName">) => `${TRACK_LABELS[track]}, ${semesterName}.`;
/** "Web dev, C12, Spring. Your section meets Friday 3:00 PM." */
export const aboutPlace = ({ track, semesterName, sectionName, as }: DocsPlace) => `${aboutTrack({ track, semesterName })} ${as === "FELLOW" ? `Your section meets ${sectionName}.` : `You're looking at the ${sectionName} section.`}`;

export function Picked({ picks }: { picks: Picks }) {
  return picks.length > 0 && <div className="mb-6 grid gap-2">{picks.map((pick) => <FilterLinks key={pick.label} {...pick} />)}</div>;
}

export type FrameProps = { sets: readonly DocSet[]; /** What keeps the section in the links of the menu. */ inSection: string; picks: Picks };

/** What the pages of the class docs have around them. `current` is the address of the page, without the section. */
export function DocsFrame({ sets, inSection, picks, current, title, description, actions, children }: FrameProps & { current: string; title: string; description?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <DocsSwitch sets={sets} current="class" />
      <MenuFrame
        label="Class docs"
        folded="All class docs"
        pages={[{ url: `${SYLLABUS}${inSection}`, title: "Syllabus" }, ...CLASS_PAGES.map(({ slug, title: name }) => ({ url: `${SYLLABUS}/${slug}${inSection}`, title: name }))]}
        current={`${current}${inSection}`}
        title={title}
        description={description}
        actions={actions}
      >
        <Picked picks={picks} />
        {children}
      </MenuFrame>
    </>
  );
}

/** For a track whose syllabus is a document somewhere else. It has no other pages here. */
export function Elsewhere({ sets, picks, track, link }: Pick<FrameProps, "sets" | "picks"> & { track: TrackName; link: string }) {
  return (
    <>
      <DocsSwitch sets={sets} current="class" />
      <PageHeader title="Syllabus" />
      <Picked picks={picks} />
      <EmptyState
        icon={<BookOpen aria-hidden="true" />}
        title={`The ${TRACK_LABELS[track].toLowerCase()} syllabus is a document of its own`}
        body="It opens in a new tab."
        action={
          <Button asChild>
            <a href={link} target="_blank" rel="noreferrer">
              Open the syllabus <ExternalLink aria-hidden="true" />
            </a>
          </Button>
        }
      />
    </>
  );
}

/** For a fellow or someone on staff without a section to read the docs of, or whose track has no syllabus yet. */
export function NoPlace({ sets, droppedOut = false, noneYet = false }: { sets: readonly DocSet[]; droppedOut?: boolean; noneYet?: boolean }) {
  const [title, body] = noneYet
    ? ["There's no syllabus for your track yet", "It shows up here once there is one."]
    : droppedOut
      ? ["You're not in a cohort right now", "The class docs are for the people in a section."]
      : ["You're not in a section yet", "The syllabus and the other class docs show up here once you're in a section."];
  return (
    <>
      <DocsSwitch sets={sets} current="class" />
      <PageHeader title="Class docs" />
      <EmptyState icon={<BookOpen aria-hidden="true" />} title={title} body={body} />
    </>
  );
}
