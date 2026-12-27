import { describe, expect, it } from "vitest";

import { TRACKS } from "../permissions";
import { readTrackFile } from "./track-file";

const people = ["ana", "ben", "cy"].map((id) => ({ id, email: `${id}@example.com` }));
const read = (lines: string[], mine: readonly ("WEB_DEV" | "DATA_SCIENCE")[] = TRACKS) => readTrackFile(["Name,Email,Track", ...lines].join("\n"), people, mine);

describe("a CSV file with tracks", () => {
  it("says who gets which track, however the track is written", () => {
    expect(read(["Ana,ANA@example.com,Web dev", "Ben,ben@example.com,data_science", "Cy,cy@example.com,Web Development"])).toEqual({ tracks: { WEB_DEV: ["ana", "cy"], DATA_SCIENCE: ["ben"] }, skipped: [] });
    expect(readTrackFile("Email address,Spring track\nana@example.com,DS", people, TRACKS)).toMatchObject({ tracks: { DATA_SCIENCE: ["ana"] } });
  });

  it("leaves out a line that isn't clear, and says why", () => {
    const answer = read(["Ana,ana@example.com,", "Ben,ben@example.com,Design", "Di,di@example.com,Web dev", "X,not an email,Web dev", "Cy,cy@example.com,Web dev", "Cy,cy@example.com,Data science", "Cy,cy@example.com,Web dev"]);
    expect(answer).toMatchObject({ tracks: { WEB_DEV: [], DATA_SCIENCE: [] } });
    expect("skipped" in answer && answer.skipped.map(({ line, why }) => [line, why])).toEqual([[2, "No track there yet"], [3, "We don't know the track “Design”"], [4, "They aren't on this list"], [5, "That isn't an email address"], [7, "They're in the file with two tracks"], [8, "They're in the file with two tracks"]]);
  });

  it("only sets the tracks that the one who asks is staff of", () => {
    expect(read(["Ana,ana@example.com,Web dev", "Ben,ben@example.com,Data science"], ["WEB_DEV"])).toEqual({ tracks: { WEB_DEV: ["ana"], DATA_SCIENCE: [] }, skipped: [{ line: 3, text: "ben@example.com", why: "Only the staff of Data science can do this" }] });
  });

  it("needs both columns", () => {
    expect(readTrackFile("", people, TRACKS)).toHaveProperty("error");
    expect(readTrackFile("Email\nana@example.com", people, TRACKS)).toEqual({ error: "The file needs a column called Email and one called Track." });
  });
});
