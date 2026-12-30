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
    expect(titles(viewer(place("FELLOW")), [badge])).toEqual(["Overview", "Advancement", "AI help", "Agent logs"]);
    expect(oldParts(pagesFor(viewer(place("FELLOW")), [badge]))).toEqual({ "homework-feed": "/homework", "ai-help": "/me/ai-help", "agent-logs": "/me/agent-logs", badges: "/me/advancement" });
  });

  it("are only the first one for everyone else, and advancement for someone who has badges", () => {
    expect(titles(viewer(), [])).toEqual(["Overview"]);
    expect(titles(viewer(place("TA")), [])).toEqual(["Overview"]);
    expect(titles(viewer(), [badge])).toEqual(["Overview", "Advancement"]);
    // An old link goes nowhere without the page.
    expect(oldParts(pagesFor(viewer(), [badge]))).toEqual({ badges: "/me/advancement" });
  });

  it("have one about keys for whoever has a key or could have one", () => {
    expect(titles(viewer(place("TA")), [], true)).toEqual(["Overview", "Keys"]);
  });

  it("have the team of whoever is on one, and all teams for whoever may see them", () => {
    expect(titles(viewer(place("FELLOW")), [], false, { own: true, all: true })).toEqual(["Overview", "Your team", "All teams", "AI help", "Agent logs"]);
    expect(titles(viewer(place("TA")), [], false, { own: false, all: true })).toEqual(["Overview", "All teams"]);
  });

  it("leave what they turned in for a fellow who was dropped", () => {
    expect(titles(viewer(place("FELLOW", true)), [])).toEqual(["Overview", "Homework"]);
    expect(oldParts(pagesFor(viewer(place("FELLOW", true)), []))).toEqual({ "homework-feed": "/me/homework" });
  });
});
