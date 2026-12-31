import { expect, it } from "vitest";

import type { BadgeToSee } from "../badges/badges";
import type { HomeworkViewer } from "../homework/access";
import type { TrackName } from "../permissions";
import { advancementPages } from "./advancement-pages";

const place = (more: { dropped?: true; track?: TrackName; semesterId?: string } = {}) => ({ role: "FELLOW" as const, sectionId: "friday", sectionName: "Friday", sectionSlug: "friday", cohortId: "c12", semesterId: "spring", track: "WEB_DEV" as const, ...more });
const viewer = (...places: HomeworkViewer["places"]): HomeworkViewer => ({ userId: "me", places });
const level: BadgeToSee = { kind: "LEVEL", label: "FE1", picture: "/fe1.webp", shown: false };
const role: BadgeToSee = { kind: "TPM", label: "TPM", picture: "/tpm.webp", shown: false };
const titles = (...about: Parameters<typeof advancementPages>) => advancementPages(...about).map(({ title }) => title);

it("has all five for a fellow of a track with sprints", () => {
  expect(titles(viewer(place()), [level])).toEqual(["Your level", "Evidence", "Week by week", "Badges and kudos", "Standup notes"]);
  expect(titles(viewer(place({ track: "DATA_SCIENCE" })), [level])).toEqual(["Your level", "Evidence", "Week by week", "Badges and kudos"]);
});

it("keeps what a fellow did after they were dropped or changed tracks", () => {
  expect(titles(viewer(place({ dropped: true })), [level])).toEqual(["Your level", "Evidence", "Badges and kudos", "Standup notes"]);
  expect(titles(viewer(place({ track: "DATA_SCIENCE" }), place({ semesterId: "fall" })), [level])).toContain("Standup notes");
});

it("has only the badges for someone who was never a fellow, so the row of pages isn't there", () => {
  expect(advancementPages(viewer(), [role])).toEqual([{ url: "/me/advancement/badges", title: "Badges and kudos" }]);
});
