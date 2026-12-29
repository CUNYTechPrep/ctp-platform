import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { ClassListView } from "../../app/teaching/attendance/class-list-view";
import { ClassView } from "../../app/teaching/attendance/[id]/class-view";
import { WheelView } from "../../app/teaching/attendance/[id]/wheel/wheel-view";
import { WaitingBox } from "../../components/attendance/waiting-box";
import { NO_MARK, withChange, type ClassChange, type ClassPerson, type ClassSheet, type Mark, type OwnClass } from "../../lib/attendance/marks";

const person = (name: string, mark: Partial<Mark> = {}, more: Partial<ClassPerson> = {}): ClassPerson => ({ userId: name.split(" ")[0]!.toLowerCase(), name, mark: { ...NO_MARK, ...mark }, quiet: false, lastPart: null, cameraFree: false, cameraUntil: null, quietUntil: null, ...more });
const sheet: ClassSheet = {
  id: "class-3",
  week: 3,
  startsAt: "2027-02-12T20:00:00.000Z",
  section: { name: "Friday 3:00 PM", slug: "friday" },
  inPerson: false,
  confirmed: null,
  open: true,
  started: true,
  people: [person("Ana Lima"), person("Bo Chen", {}, { lastPart: 1 }), person("Cy Patel", { excused: true, reason: "A family thing" }), person("Dee Moss", {}, { quiet: true })],
  moved: [],
  notHereYet: ["example-newcomer"],
  lastWeek: 13,
};

// Answers like the server does: with the class as it is now.
let now = sheet;
const save = createFetchStub(() => jsonResponse({ sheet: now }));
const sent = () => (save.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as ClassChange);
const start = (first: ClassSheet) => () => {
  now = first;
  const stop = save.install();
  save.spy.mockImplementation(async (_input, init) => {
    const change = JSON.parse(String(init?.body)) as ClassChange;
    now = change.do === "confirm" ? { ...now, confirmed: { at: "2027-02-12T22:00:00.000Z", by: "Priya Nair" } } : change.do === "open-again" ? { ...now, confirmed: null } : withChange(now, change);
    return jsonResponse({ sheet: now });
  });
  return stop;
};

const meta = { title: "Pages/Attendance", component: ClassView, args: { sheet }, parameters: { pathname: "/teaching/attendance/class-3" }, beforeEach: start(sheet) } satisfies Meta<typeof ClassView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Everyone but one is here. The absence needs "Excused" or "Unexcused", and neither is picked until someone picks it. */
export const MarkingAClass: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const confirm = canvas.getByRole("button", { name: "Confirm this class" });
    await expect(confirm).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Absent for Bo Chen" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("Bo Chen is absent.");
    const absence = canvas.getByRole("group", { name: "Absence of Bo Chen" });
    for (const button of within(absence).getAllByRole("button")) await expect(button).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(canvas.getByRole("button", { name: "The others are here" }));
    // Someone who's excused ahead isn't marked with the others.
    await expect(canvas.getByText("2 here, 0 late, 2 absent, 0 not marked.")).toBeVisible();
    await expect(canvas.getByText("Still open: 1 absence needs Excused or Unexcused.")).toBeVisible();
    await userEvent.click(within(absence).getByRole("button", { name: "Unexcused for Bo Chen" }));
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);
    await expect(await canvas.findByText(/^Confirmed by Priya Nair/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Here for Ana Lima" })).toBeDisabled();
    await expect(sent()).toEqual([{ do: "mark", userId: "bo", state: "ABSENT" }, { do: "everyone-here" }, { do: "excuse", userId: "bo", excused: false }, { do: "confirm" }]);
  },
};

/** A wrong tap goes back with one more. */
export const TakingATapBack: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Late for Ana Lima" }));
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(canvas.getByRole("button", { name: "Late for Ana Lima" })).toHaveAttribute("aria-pressed", "false");
    await waitFor(() => expect(sent()).toEqual([{ do: "mark", userId: "ana", state: "LATE" }, { do: "mark", userId: "ana", state: null }]));
  },
};

/** In person there are no cameras. */
export const InPerson: Story = {
  args: { sheet: { ...sheet, people: sheet.people.map((one) => ({ ...one, mark: { ...NO_MARK, state: "HERE" as const } })) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Camera off for Ana Lima" })).toBeVisible();
    await userEvent.click(canvas.getByRole("switch", { name: "In person, so no cameras" }));
    await expect(canvas.queryByRole("button", { name: "Camera off for Ana Lima" })).toBeNull();
  },
};

const asked = { status: "ASKED" as const, reason: "I was at the doctor and forgot to say.", at: "2027-02-13T15:00:00.000Z" };
/** Confirmed, and someone asked afterwards. */
export const Confirmed: Story = {
  args: { sheet: { ...sheet, confirmed: { at: "2027-02-12T22:00:00.000Z", by: "Priya Nair" }, people: [person("Ana Lima", { state: "HERE", tookPart: true }), person("Bo Chen", { state: "ABSENT", excused: false, ask: asked }), person("Cy Patel", { state: "ABSENT", excused: true, reason: "A family thing" })] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(asked.reason)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Excuse Bo Chen" }));
    await waitFor(() => expect(sent()).toEqual([{ do: "answer", userId: "bo", approve: true, askedAt: asked.at }]));
  },
};

/** Someone asked about this class and is in another section by now. Whoever teaches this one still answers. */
export const AskedByAFellowWhoMoved: Story = {
  args: { sheet: { ...sheet, confirmed: { at: "2027-02-12T22:00:00.000Z", by: "Priya Nair" }, people: [person("Ana Lima", { state: "HERE" })], moved: [person("Bo Chen", { state: "ABSENT", excused: false, ask: asked })] } },
  play: async ({ canvasElement }) => {
    const moved = within(within(canvasElement).getByRole("region", { name: "In another section now" }));
    await expect(moved.getByText(asked.reason)).toBeVisible();
    await userEvent.click(moved.getByRole("button", { name: "Don't excuse Bo Chen" }));
    await waitFor(() => expect(sent()).toEqual([{ do: "answer", userId: "bo", approve: false, askedAt: asked.at }]));
  },
};

/** Before the class there are only excuses, and how long a camera can be off or someone isn't called on. */
export const BeforeTheClass: Story = {
  args: { sheet: { ...sheet, open: false, started: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Here for Ana Lima" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Excused ahead for Ana Lima" }));
    await expect(await canvas.findByRole("textbox", { name: "Reason, if you want for Ana Lima" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Camera and speaking for Bo Chen" }));
    const dialog = await within(document.body).findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.click(within(dialog).getByRole("combobox", { name: "Excused from speaking" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "The rest of the semester" }));
    await waitFor(() => expect(sent().at(-1)).toEqual({ do: "exception", userId: "bo", kind: "SPEAKING", off: false, untilWeek: null }));
    // The list fades out before the page is checked.
    await waitFor(() => expect(document.querySelector("[role=listbox]")).toBeNull());
  },
};

/** What didn't save goes back to how it was. */
export const NotSaved: Story = {
  play: async ({ canvasElement }) => {
    save.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "This class is confirmed. Press Change the marks first." }, 409));
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Here for Ana Lima" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("This class is confirmed.");
    await expect(canvas.getByRole("button", { name: "Here for Ana Lima" })).toHaveAttribute("aria-pressed", "false");
  },
};

/** Someone else confirmed it since, so the page shows that, with the button to change the marks. */
export const ConfirmedBySomeoneElse: Story = {
  play: async ({ canvasElement }) => {
    save.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "This class is confirmed. Press Change the marks first.", sheet: { ...sheet, confirmed: { at: "2027-02-12T22:00:00.000Z", by: "Priya Nair" } } }, 409));
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Here for Ana Lima" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("This class is confirmed.");
    await expect(canvas.getByRole("button", { name: "Change the marks" })).toBeVisible();
  },
};

/** Without an answer it can have been saved, so the page doesn't say that it wasn't. */
export const NoAnswer: Story = {
  play: async ({ canvasElement }) => {
    save.spy.mockImplementation(async () => jsonResponse({}, 503));
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Here for Ana Lima" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("We couldn't tell if that was saved.");
  },
};

export const AllClasses: Story = {
  render: () => {
    const one = (week: number, more = {}) => ({ id: `class-${week}`, week, startsAt: new Date(Date.UTC(2027, 0, 29 + (week - 1) * 7, 20)), inPerson: false, confirmed: false, marked: false, asked: 0, excusedAhead: 0, ...more });
    return <ClassListView sections={[{ slug: "friday", name: "Friday 3:00 PM" }, { slug: "tuesday", name: "Tuesday 6:30 PM" }]} section={{ slug: "friday", name: "Friday 3:00 PM" }} classes={[one(1, { confirmed: true, marked: true, asked: 1 }), one(2, { marked: true, inPerson: true }), one(3), one(4, { excusedAhead: 2 })]} now={new Date("2027-02-13T00:00:00Z")} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("listitem").map((row) => /Confirmed|Not confirmed yet|Not marked|Coming up/.exec(row.textContent ?? "")?.[0])).toEqual(["Confirmed", "Not confirmed yet", "Not marked", "Coming up"]);
    await expect(canvas.getByText("1 asked to be excused")).toBeVisible();
  },
};

/** For a screen that everyone sees: first names, and nothing else. */
export const TheWheel: Story = {
  render: () => <WheelView classId="class-3" week={3} people={["Ana", "Bo", "Cy", "Dee", "Eli", "Fay"].map((name) => ({ userId: name.toLowerCase(), name }))} pick={() => 1} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Spin" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Bo"), { timeout: 6000 });
    await userEvent.click(canvas.getByRole("button", { name: "Took part" }));
    await waitFor(() => expect(canvas.getByText("On the wheel: Ana, Cy, Dee, Eli, Fay.")).toBeInTheDocument());
    await expect(sent()).toEqual([{ do: "took-part", userId: "bo", tookPart: true }]);
    await userEvent.click(canvas.getByRole("button", { name: "Spin" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Skip for now" }, { timeout: 6000 }));
    await expect(canvas.getByText("On the wheel: Ana, Dee, Eli, Fay.")).toBeInTheDocument();
  },
};

const missed: OwnClass = { id: "class-2", week: 2, startsAt: new Date("2027-02-05T20:00:00Z"), inPerson: false, outcome: "unexcused", excusedAhead: false, reason: "", ask: null };
/** Above a fellow's weekly entry. They can still ask, and the entry counts either way. */
export const WhatAPromotionWaitsFor: Story = {
  render: () => <WaitingBox userId="maya" now={new Date("2027-02-13T00:00:00Z")} waiting={{ ladder: true, classes: [missed, { ...missed, id: "class-3", week: 3, startsAt: new Date("2027-02-12T20:00:00Z"), outcome: "camera-unexcused", ask: { ...asked, reason: "" } }], missing: [{ title: "Longest name", week: 1, href: "/homework/week/1/longest-name", asked: false }], late: [] }} />,
  play: async ({ canvasElement }) => {
    save.spy.mockImplementation(async () => jsonResponse({ asked: true }));
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Unexcused absence, Friday, February 5.")).toBeVisible();
    await expect(canvas.getByText("Turn in your entry anyway. It counts for your next promotion.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Take back my request for Friday, February 12" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Ask to be excused for Friday, February 5" }));
    const dialog = await within(document.body).findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.type(within(dialog).getByLabelText("Your reason"), "I was at the doctor");
    await userEvent.click(within(dialog).getByRole("button", { name: "Send my request" }));
    await waitFor(() => expect(sent()).toEqual([{ openedBy: "maya", reason: "I was at the doctor" }]));
  },
};

/** On a track without the ladder, nothing is said about promotions. */
export const OnlyAttendance: Story = {
  render: () => <WaitingBox userId="maya" now={new Date("2027-02-13T00:00:00Z")} waiting={{ ladder: false, classes: [missed], missing: [], late: [] }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("heading", { name: "Your attendance" })).toBeVisible();
    await expect(canvasElement).not.toHaveTextContent(/promotion/i);
  },
};
