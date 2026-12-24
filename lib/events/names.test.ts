import { describe, expect, it } from "vitest";
import { isValidEventName, parseEventName } from "./names";

describe("event names", () => {
  it.each(["core.profile.updated", "events.rsvp.checked_in", "showcase.project.viewed", "experiments.exposure.logged"])(
    "%s follows the convention",
    (name) => {
      expect(isValidEventName(name)).toBe(true);
    },
  );

  it.each([
    "profile.updated",
    "core.profile.updated.again",
    "Core.profile.updated",
    "core.profileUpdated.done",
    "core.profile.",
    "core..updated",
    "unknown.profile.updated",
    "core.1profile.updated",
    `core.${"x".repeat(80)}.updated`,
  ])("%s breaks the convention", (name) => {
    expect(isValidEventName(name)).toBe(false);
  });

  it("splits a name into module, object and action", () => {
    expect(parseEventName("events.rsvp.checked_in")).toEqual({ module: "events", object: "rsvp", action: "checked_in" });
  });
});
