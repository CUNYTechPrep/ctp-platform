import { describe, expect, it } from "vitest";

import type { BadgeToSee } from "../badges/badges";
import type { HomeworkViewer } from "../homework/access";
import { oldParts, pagesFor } from "./pages";

const place = (role: "FELLOW" | "TA", dropped = false) => ({ role, dropped, sectionId: "friday", sectionName: "Friday", sectionSlug: "friday", cohortId: "c12", semesterId: "spring", track: "WEB_DEV" as const });
const viewer = (...places: HomeworkViewer["places"]): HomeworkViewer => ({ userId: "me", places });
const badge: BadgeToSee = { kind: "TPM", label: "TPM", picture: "/tpm.webp", shown: false };
const titles = (...about: Parameters<typeof pagesFor>) => pagesFor(...about).map(({ title }) => title);

describe("the pages of a dashboard", () => {
  it("are all there for a fellow", () => {
    expect(titles(viewer(place("FELLOW")), [badge])).toEqual(["Dashboard", "Advancement", "Your AI"]);
    expect(oldParts(pagesFor(viewer(place("FELLOW")), [badge]), viewer(place("FELLOW")))).toEqual({ "homework-feed": "/homework", "ai-help": "/me/ai#ai-help", "agent-logs": "/me/ai#agent-logs", badges: "/me/advancement" });
  });

  it("are only the first one for everyone else, and advancement for someone who has badges", () => {
    expect(titles(viewer(), [])).toEqual(["Dashboard"]);
    expect(titles(viewer(place("TA")), [])).toEqual(["Dashboard"]);
    expect(titles(viewer(), [badge])).toEqual(["Dashboard", "Advancement"]);
    // An old link goes nowhere without the page.
    expect(oldParts(pagesFor(viewer(), [badge]), viewer())).toEqual({ badges: "/me/advancement" });
  });

  it("have one about their AI for whoever has a key or could have one", () => {
    expect(titles(viewer(place("TA")), [], true)).toEqual(["Dashboard", "Your AI"]);
    // The keys, and not the parts for a fellow.
    expect(oldParts(pagesFor(viewer(place("TA")), [], true), viewer(place("TA")))).toEqual({});
  });

  it("have the team of whoever is on one, and all teams for whoever may see them", () => {
    expect(titles(viewer(place("FELLOW")), [], false, { own: true, sprints: true, any: true, all: true })).toEqual(["Dashboard", "Sprint", "Every team", "Your team", "Sprint recap", "Your AI"]);
    expect(titles(viewer(place("TA")), [], false, { own: false, sprints: false, any: true, all: true })).toEqual(["Dashboard", "Every team", "Sprint recap"]);
    // A team that plans somewhere else can look at the sprints of the others.
    expect(titles(viewer(place("FELLOW")), [], false, { own: true, sprints: false, any: true, all: true })).toEqual(["Dashboard", "Every team", "Your team", "Sprint recap", "Your AI"]);
  });

  it("leave what they turned in for a fellow who was dropped", () => {
    expect(titles(viewer(place("FELLOW", true)), [])).toEqual(["Dashboard", "Homework"]);
    expect(oldParts(pagesFor(viewer(place("FELLOW", true)), []), viewer(place("FELLOW", true)))).toEqual({ "homework-feed": "/me/homework" });
  });
});
