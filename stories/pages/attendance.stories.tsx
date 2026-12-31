import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { ClassListView } from "../../app/teaching/attendance/class-list-view";
import { MadeUpClassView } from "../../app/teaching/attendance/made-up/made-up-class-view";
import { ClassView } from "../../app/teaching/attendance/[id]/class-view";
import { RulesCard } from "../../app/teaching/attendance/rules-card";
import { WheelView } from "../../app/teaching/attendance/[id]/wheel/wheel-view";
import { AskAboutClass } from "../../components/attendance/ask-about-class";
import { WaitingBox } from "../../components/attendance/waiting-box";
import type { LiveEvent, LiveSource } from "../../lib/attendance/live";
import { NO_MARK, withChange, type ClassChange, type ClassPerson, type ClassSheet, type Mark, type OwnClass } from "../../lib/attendance/marks";

const person = (name: string, mark: Partial<Mark> = {}, more: Partial<ClassPerson> = {}): ClassPerson => ({ userId: name.split(" ")[0]!.toLowerCase(), name, mark: { ...NO_MARK, ...mark }, quiet: false, lastPart: null, cameraFree: false, cameraFrom: null, cameraUntil: null, quietFrom: null, quietUntil: null, ...more });
const sheet: ClassSheet = {
  id: "class-3",
  week: 3,
  startsAt: "2027-02-12T20:00:00.000Z",
  section: { name: "Friday 3:00 PM", slug: "friday" },
  inPerson: false,
  rules: { lateAfter: 10, cameraShare: 75 },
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
const sent = () => (save.spy.mock.calls as unknown as [string, RequestInit][]).flatMap(([, init]) => (init.body ? [JSON.parse(String(init.body)) as ClassChange] : []));
/** Someone comes back to this tab. */
const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));
const start = (first: ClassSheet) => () => {
  now = first;
  const stop = save.install();
  save.spy.mockImplementation(async (_input, init) => {
    // The page reads the class again by itself. A story that's about that says what comes back.
    if (!init?.body) return jsonResponse({}, 503);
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
    await expect(canvas.getByRole("link", { name: "Help with confirming a class, opens in a new tab" })).toHaveAttribute("href", "/docs/marking-attendance#marking-a-class");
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
    await expect(canvas.getByRole("status")).toHaveTextContent("This class is confirmed.");
    // A confirmed mark is words. The buttons come back with "Change the marks".
    await expect(canvas.queryByRole("button", { name: "Here for Ana Lima" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Change the marks" })).toBeVisible();
    await expect(canvas.getByText(/counts for nobody until you confirm it again/)).toBeVisible();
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

const moment = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Tapping the picked one takes it away. The second tap of a double tap doesn't. */
export const TakingAMarkAway: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const late = canvas.getByRole("button", { name: "Late for Ana Lima" });
    await userEvent.dblClick(late);
    await expect(late).toHaveAttribute("aria-pressed", "true");
    await moment(700);
    await userEvent.click(late);
    await expect(late).toHaveAttribute("aria-pressed", "false");
    await expect(canvas.getByRole("status")).toHaveTextContent("Ana Lima isn't marked now.");
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(late).toHaveAttribute("aria-pressed", "true");
    // The same for Excused and Unexcused.
    await userEvent.click(canvas.getByRole("button", { name: "Absent for Bo Chen" }));
    const absence = within(canvas.getByRole("group", { name: "Absence of Bo Chen" }));
    await userEvent.click(absence.getByRole("button", { name: "Unexcused for Bo Chen" }));
    await moment(700);
    await userEvent.click(absence.getByRole("button", { name: "Unexcused for Bo Chen" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("Neither is picked for Bo Chen now.");
    await waitFor(() => expect(sent().at(-1)).toEqual({ do: "excuse", userId: "bo", excused: null }));
  },
};

/** An excuse with a reason stays when it's tapped again, because the reason would go with it. */
export const TappingAnExcuseWithAReason: Story = {
  args: { sheet: { ...sheet, people: [person("Bo Chen", { state: "ABSENT", excused: true, reason: "Away for a family trip" })] } },
  play: async ({ canvasElement }) => {
    const excused = within(canvasElement).getByRole("button", { name: "Excused for Bo Chen" });
    await userEvent.click(excused);
    await expect(excused).toHaveAttribute("aria-pressed", "true");
    await expect(within(canvasElement).getByRole("textbox")).toHaveValue("Away for a family trip");
    await expect(sent()).toEqual([]);
  },
};

/** The row stays for a moment, so a double tap doesn't mark whoever moves up. */
export const ADoubleTapOnTookPart: Story = {
  args: { sheet: { ...sheet, people: [person("Ana Lima", { state: "HERE" }), person("Bo Chen", { state: "HERE" }), person("Cy Patel", { state: "HERE" })] } },
  play: async ({ args, canvasElement }) => {
    now = args.sheet;
    const list = within(within(canvasElement).getByRole("region", { name: "Who hasn't taken part yet" }));
    await userEvent.dblClick(list.getByRole("button", { name: "Took part for Ana Lima" }));
    await waitFor(() => expect(sent()).toEqual([{ do: "took-part", userId: "ana", tookPart: true }]));
    await waitFor(() => expect(list.queryByText("Ana Lima")).toBeNull(), { timeout: 4000 });
    await userEvent.click(list.getByRole("button", { name: "Took part for Bo Chen" }));
    await userEvent.click(list.getByRole("button", { name: "Undo for Bo Chen" }));
    await expect(list.getByRole("button", { name: "Took part for Bo Chen" })).not.toHaveAttribute("aria-disabled");
    await waitFor(() => expect(sent().at(-1)).toEqual({ do: "took-part", userId: "bo", tookPart: false }));
    // Pressed again, the row stays its whole time. The first press doesn't cut it short.
    await new Promise((done) => setTimeout(done, 1200));
    await userEvent.click(list.getByRole("button", { name: "Took part for Bo Chen" }));
    await new Promise((done) => setTimeout(done, 1200));
    await expect(list.getByRole("button", { name: "Undo for Bo Chen" })).toBeVisible();
  },
};

/** The page looks for what someone else marked. Not while someone types a reason. */
export const TwoPeopleMarking: Story = {
  args: { every: 200, sheet: { ...sheet, people: [person("Cy Patel", { state: "ABSENT", excused: true })] } },
  play: async ({ canvasElement }) => {
    const looks = () => save.spy.mock.calls.length;
    // Someone else marked Bo meanwhile.
    save.spy.mockImplementation(async () => jsonResponse({ sheet: { ...sheet, people: [person("Bo Chen", { state: "HERE" }), person("Cy Patel", { state: "ABSENT", excused: true })] } }));
    await waitFor(() => expect(within(canvasElement).getByRole("button", { name: "Here for Bo Chen" })).toHaveAttribute("aria-pressed", "true"));
    await waitFor(() => expect(looks()).toBeGreaterThan(2));
    await userEvent.click(within(canvasElement).getByRole("textbox", { name: "Reason for Cy Patel (optional)" }));
    const before = looks();
    await moment(600);
    await expect(looks()).toBe(before);
  },
};

/** Their camera can be off from a later class on. Picking one here doesn't end that. */
export const AnExcuseThatStartsLater: Story = {
  args: { sheet: { ...sheet, people: [person("Ana Lima", {}, { cameraFrom: 4 }), person("Bo Chen", { state: "HERE" }, { cameraFree: true, cameraFrom: 2, cameraUntil: 5 })] } },
  play: async ({ args, canvasElement }) => {
    now = args.sheet;
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Camera can be off")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Camera and speaking for Ana Lima" }));
    const screen = within(document.body);
    const dialog = within(await screen.findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/^Already set from Week 4 on\./)).toBeVisible());
    await userEvent.click(dialog.getByRole("combobox", { name: "Camera can be off" }));
    await userEvent.click(await screen.findByRole("option", { name: "Only this class" }));
    await waitFor(() => expect(dialog.getByRole("combobox", { name: "Camera can be off" })).toHaveTextContent("The rest of the semester"));
  },
};

/** A phone that locks stops the page, so marks that wait for an earlier one go out right then. */
export const ThePhoneLocks: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    save.spy.mockImplementation(() => new Promise<Response>(() => {}));
    const [first, second] = sheet.people;
    await userEvent.click(canvas.getByRole("button", { name: `Here for ${first!.name}` }));
    await userEvent.click(canvas.getByRole("button", { name: `Late for ${second!.name}` }));
    // The first one is on its way still, so another mark for the same fellow waits for its turn.
    await userEvent.click(canvas.getByRole("button", { name: `Late for ${first!.name}` }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "visibilityState");
    await expect(sent()).toEqual([expect.objectContaining({ userId: first!.userId }), expect.objectContaining({ userId: second!.userId, state: "LATE" })]);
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
    await expect(canvas.getByText("Here")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Excuse Bo Chen" }));
    await waitFor(() => expect(sent()).toEqual([{ do: "answer", userId: "bo", approve: true, askedAt: asked.at }]));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("You excused Bo Chen. What they wrote is deleted."));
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
  args: { sheet: { ...sheet, open: false, started: false }, clock: () => Date.parse("2027-02-12T18:30:00Z") },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Here for Ana Lima" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Excused ahead for Ana Lima" }));
    await expect(await canvas.findByRole("textbox", { name: "Reason for Ana Lima (optional)" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Camera and speaking for Bo Chen" }));
    const dialog = await within(document.body).findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.click(within(dialog).getByRole("combobox", { name: "Excused from speaking" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "The rest of the semester" }));
    await waitFor(() => expect(sent().at(-1)).toEqual({ do: "exception", userId: "bo", kind: "SPEAKING", off: false, untilWeek: null }));
    // The list fades out before the page is checked.
    await waitFor(() => expect(document.querySelector("[role=listbox]")).toBeNull());
    await expect(await within(dialog).findByRole("combobox", { name: "Excused from speaking" })).toHaveTextContent("The rest of the semester");
    await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent("Saved."));
  },
};

/** The page was opened early. An hour before class the marks are there by themselves. */
export const OpensByItself: Story = {
  args: { sheet: { ...sheet, open: false, started: false }, clock: () => Date.parse("2027-02-12T19:01:00Z") },
  play: async ({ args, canvasElement }) => {
    now = args.sheet;
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Here for Ana Lima" }));
    await expect(canvas.getByText("You can confirm it once it has started.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Confirm this class" })).toBeDisabled();
  },
};

/** Before anyone is marked, the camera can already be. So nothing moves while someone goes down the list. */
export const CameraFirst: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Camera off for Ana Lima" }));
    await expect(canvas.queryByRole("group", { name: "Camera off of Ana Lima" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "The others are here" }));
    await expect(canvas.queryByRole("group", { name: "Camera off of Ana Lima" })).toBeVisible();
    // Cy is excused ahead, so there's no camera to mark.
    await expect(canvas.queryByRole("button", { name: "Camera off for Cy Patel" })).toBeNull();
    await expect(canvas.getByText("Still open: 1 camera needs Excused or Unexcused.")).toBeVisible();
  },
};

/** The answer to a request takes a while. A second press does nothing, and there's one place to answer. */
export const AnsweringSlowly: Story = {
  args: { sheet: { ...sheet, confirmed: { at: "2027-02-12T22:00:00.000Z", by: "Priya Nair" }, people: [person("Ana Lima"), person("Bo Chen", { state: "ABSENT", excused: false, ask: { status: "ASKED", reason: "I was at the doctor.", at: "2027-02-13T15:00:00.000Z" } })] } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("group", { name: "Absence of Bo Chen" })).toBeNull();
    await expect(canvas.getByText("Not marked: Ana Lima. They may have signed in after this was confirmed.")).toBeVisible();
    let answer = () => {};
    save.spy.mockImplementation(() => new Promise<Response>((done) => (answer = () => done(jsonResponse({ sheet: { ...args.sheet, people: [args.sheet.people[0], person("Bo Chen", { state: "ABSENT", excused: true })] } })))));
    await userEvent.click(canvas.getByRole("button", { name: "Excuse Bo Chen" }));
    const busy = canvas.getByRole("button", { name: "Excusing…" });
    await expect(busy).toHaveFocus();
    await userEvent.click(busy);
    await userEvent.click(canvas.getByRole("button", { name: "Don't excuse Bo Chen" }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    answer();
    await expect(await canvas.findByRole("group", { name: "Absence of Bo Chen" })).toBeVisible();
    await expect(sent()).toHaveLength(1);
  },
};

/** What didn't save goes back to how it was. */
export const NotSaved: Story = {
  play: async ({ canvasElement }) => {
    save.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "This class is confirmed. Press Change the marks first." }, 409));
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Here for Ana Lima" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Not saved. This class is confirmed.");
    await expect(canvas.getByRole("button", { name: "Here for Ana Lima" })).toHaveAttribute("aria-pressed", "false");
    await expect(canvas.getByText("1 not saved")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Leave it as it is for Ana Lima" }));
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

/** Confirming right after a mark that doesn't save. It waits for the mark, and then doesn't go out. */
export const ConfirmingTooSoon: Story = {
  args: { sheet: { ...sheet, people: sheet.people.map((one) => ({ ...one, mark: { ...NO_MARK, state: "HERE" as const } })) } },
  play: async ({ args, canvasElement }) => {
    now = args.sheet;
    const canvas = within(canvasElement);
    let refuse = () => {};
    save.spy.mockImplementationOnce(() => new Promise<Response>((resolve) => (refuse = () => resolve(jsonResponse({}, 422)))));
    await userEvent.click(canvas.getByRole("button", { name: "Late for Bo Chen" }));
    await userEvent.click(canvas.getByRole("button", { name: "Confirm this class" }));
    refuse();
    await expect(await canvas.findByText("Not confirmed. A mark before it isn't saved.")).toBeVisible();
    await expect(sent()).toEqual([{ do: "mark", userId: "bo", state: "LATE" }]);
    await userEvent.click(canvas.getByRole("button", { name: "Try again for Bo Chen" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Confirm this class" })).toBeEnabled());
    await userEvent.click(canvas.getByRole("button", { name: "Confirm this class" }));
    await expect(await canvas.findByText(/Confirmed by Priya Nair/)).toBeVisible();
  },
};

/** Two taps on the same fellow, and only the first one fails. Trying that one again would put it over the newer one. */
export const AnOlderMarkThatFails: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    let refuse = () => {};
    save.spy.mockImplementationOnce(() => new Promise<Response>((resolve) => (refuse = () => resolve(jsonResponse({}, 422)))));
    await userEvent.click(canvas.getByRole("button", { name: "Absent for Bo Chen" }));
    await userEvent.click(canvas.getByRole("button", { name: "Late for Bo Chen" }));
    refuse();
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(canvas.queryByRole("alert")).toBeNull();
    await expect(canvas.getByRole("button", { name: "Late for Bo Chen" })).toHaveAttribute("aria-pressed", "true");
  },
};

/** The mark was saved and only the answer got lost, so the page reads the class again and has nothing to say. */
export const SavedAfterAll: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    save.spy.mockImplementation(async (_input, init) => (init?.body ? ((now = withChange(now, JSON.parse(String(init.body)) as ClassChange)), jsonResponse({}, 503)) : jsonResponse({ sheet: now })));
    await userEvent.click(canvas.getByRole("button", { name: "Here for Ana Lima" }));
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(canvas.queryByRole("alert")).toBeNull();
    await expect(canvas.getByRole("button", { name: "Here for Ana Lima" })).toHaveAttribute("aria-pressed", "true");
  },
};

/** Everyone was here, and then an "Absent" doesn't save. The class can't be confirmed without it. */
export const AMarkThatDidntSave: Story = {
  args: { sheet: { ...sheet, people: sheet.people.map((one) => ({ ...one, mark: { ...NO_MARK, state: "HERE" as const } })) } },
  play: async ({ args, canvasElement }) => {
    now = args.sheet;
    const canvas = within(canvasElement);
    const confirm = canvas.getByRole("button", { name: "Confirm this class" });
    await expect(confirm).toBeEnabled();
    // Once more by itself, and then it says so.
    save.spy.mockImplementationOnce(async () => jsonResponse({}, 503)).mockImplementationOnce(async () => jsonResponse({}, 503));
    await userEvent.click(canvas.getByRole("button", { name: "Absent for Bo Chen" }));
    const row = within(within(canvas.getByRole("list", { name: "Fellows" })).getAllByRole("listitem")[1]!);
    await expect(await row.findByRole("alert")).toHaveTextContent("We can't reach the platform, so that may not be saved.");
    await expect(confirm).toBeDisabled();
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.click(canvas.getByRole("link", { name: "Attendance" }));
    await expect(ask).toHaveBeenCalledOnce();
    ask.mockRestore();
    await userEvent.click(row.getByRole("button", { name: "Try again for Bo Chen" }));
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(canvas.getByRole("button", { name: "Absent for Bo Chen" })).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

/** "Unexcused" takes the reason away, so it can be taken back with it. */
export const GettingAReasonBack: Story = {
  args: { sheet: { ...sheet, people: [person("Bo Chen", { state: "ABSENT", excused: true, reason: "A family thing" })] } },
  play: async ({ args, canvasElement }) => {
    now = args.sheet;
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Unexcused for Bo Chen" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("Bo Chen is unexcused.");
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(canvas.getByRole("textbox", { name: "Reason for Bo Chen (optional)" })).toHaveValue("A family thing");
    await waitFor(() => expect(sent().at(-1)).toEqual({ do: "excuse", userId: "bo", excused: true, reason: "A family thing" }));
  },
};

/** Coming back to the page brings the marks as they are then. Offline or signed out it stays as it is, with what isn't saved. */
export const ComingBack: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const late = { ...sheet, people: sheet.people.map((one) => ({ ...one, mark: { ...one.mark, state: "LATE" as const } })) };
    save.spy.mockImplementation(async (_input, init) => (init?.body ? jsonResponse({}, 401) : jsonResponse({ sheet: late })));
    comeBack();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Late for Ana Lima" })).toHaveAttribute("aria-pressed", "true"));
    await userEvent.click(canvas.getByRole("button", { name: "Absent for Bo Chen" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("You're signed out, so that wasn't saved.");
    for (const answer of [async () => jsonResponse({}, 401), async () => Promise.reject(new TypeError("offline"))]) {
      save.spy.mockClear();
      save.spy.mockImplementation(answer);
      comeBack();
      await waitFor(() => expect(save.spy).toHaveBeenCalledOnce());
      await expect(canvas.getByRole("alert")).toHaveTextContent("You're signed out, so that wasn't saved.");
      await expect(canvas.getByRole("button", { name: "Late for Ana Lima" })).toHaveAttribute("aria-pressed", "true");
    }
    // Loading the whole page again would take all of it away then.
    await expect(routerMock.refresh).not.toHaveBeenCalled();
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

const AT = "2027-02-12T20:12:00.000Z";
let tell: (event: LiveEvent) => void = () => {};
/** A meeting that only does what the story says. */
const meeting: LiveSource = (on) => {
  tell = on;
  for (const event of [{ kind: "connected" }, { kind: "came", seat: "1", name: "Ana Lima", camera: true, before: true }, { kind: "came", seat: "2", name: "Bo Chen", camera: true }, { kind: "came", seat: "3", name: "iPhone", camera: true }] as const) on({ ...event, at: AT });
  return () => {};
};

/** Next to the marks: who's in the meeting, what just happened, and the marks that come from it. */
export const WhileAMeetingRuns: Story = {
  args: { meeting },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const feed = within(canvas.getByRole("log", { name: "What just happened" }));
    await expect(await feed.findByText("Bo Chen came in")).toBeVisible();
    // Ana was there already, so there's no line about it.
    await expect(feed.queryByText(/Ana Lima/)).toBeNull();
    await expect(canvas.getByText("2 of 4 in, 0 cameras off.")).toBeVisible();
    tell({ kind: "camera", seat: "2", on: false, at: AT });
    await expect(await feed.findByText("Bo Chen turned their camera off")).toBeVisible();
    await expect(canvas.getByText("In, camera off since 3:12 PM")).toBeVisible();
    await expect(canvas.getByText("2 of 4 in, 1 camera off.")).toBeVisible();
    // The page came in at 3:12, so it can't tell who was late.
    await expect(canvas.getByText("The page came in after class began, so it marks nobody as late.")).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Here for Bo Chen" })).toHaveAttribute("aria-pressed", "true"));
    await userEvent.click(canvas.getByRole("combobox", { name: 'Who is "iPhone"?' }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "Dee Moss" }));
    await expect(await feed.findByText("Dee Moss came in")).toBeVisible();
    await waitFor(() => expect(document.querySelector("[role=listbox]")).toBeNull());
    await waitFor(() => expect(canvas.getByText("3 here, 0 late, 1 absent, 0 not marked.")).toBeVisible());
    // It was someone else's phone, so what it said about Dee goes.
    await userEvent.click(canvas.getByRole("button", { name: "Change who iPhone is" }));
    await waitFor(() => expect(canvas.getByText("2 here, 0 late, 1 absent, 1 not marked.")).toBeVisible());
    await expect(canvas.getByRole("status")).toHaveTextContent("The marks of Dee Moss from the meeting are gone.");
    tell({ kind: "ended", at: AT });
    await expect(await canvas.findByText("The live updates stopped at 3:12 PM. What you see is from then.")).toBeVisible();
    // In a room there's nothing to follow.
    await userEvent.click(canvas.getByRole("switch", { name: "In person, so no cameras" }));
    await expect(canvas.queryByRole("log")).toBeNull();
  },
};

const minute = (number: number) => new Date(Date.UTC(2027, 1, 12, 20, number)).toISOString();
/** From before class until its 40th minute: Bo is late, Ana's camera was off for long, and Dee's was fine. */
const long: LiveSource = (on) => {
  tell = on;
  const events: [number, LiveEvent extends infer E ? (E extends LiveEvent ? Omit<E, "at"> : never) : never][] = [
    [-5, { kind: "connected" }],
    [-4, { kind: "came", seat: "1", name: "Ana Lima", camera: true }],
    [-2, { kind: "came", seat: "3", name: "Dee Moss", camera: true }],
    [16, { kind: "camera", seat: "1", on: false }],
    [18, { kind: "came", seat: "2", name: "Bo Chen", camera: true }],
    [22, { kind: "spoke", seat: "2" }],
    [40, { kind: "tick" }],
  ];
  for (const [at, event] of events) on({ ...event, at: minute(at) } as LiveEvent);
  return () => {};
};

/** The marks come by themselves. A tap wins, and the TA still picks Excused or Unexcused and confirms. */
export const MarkedFromTheMeeting: Story = {
  args: { meeting: long },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText("2 here, 1 late, 1 absent, 0 not marked.")).toBeVisible());
    await expect(canvas.getByText("From the meeting: late, took part. Camera on 100% of the time.")).toBeVisible();
    await expect(canvas.getByText("From the meeting: here, camera off. Camera on 40% of the time.")).toBeVisible();
    await expect(canvas.getByText("Still open: 1 camera needs Excused or Unexcused.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Confirm this class" })).toBeDisabled();
    // Bo wasn't late, says the TA, and the meeting doesn't change that back.
    await userEvent.click(canvas.getByRole("button", { name: "Here for Bo Chen" }));
    await userEvent.click(canvas.getByRole("button", { name: "Camera off for Ana Lima" }));
    tell({ kind: "tick", at: minute(50) });
    await waitFor(() => expect(sent().at(-1)).toMatchObject({ do: "meeting", people: [{ userId: "ana", cameraShare: 32 }] }));
    await expect(canvas.getByRole("button", { name: "Here for Bo Chen" })).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("button", { name: "Camera off for Ana Lima" })).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(canvas.getByRole("button", { name: "Confirm this class" }));
    await expect(await canvas.findByRole("button", { name: "Change the marks" })).toBeVisible();
    await expect(sent().map((change) => change.do)).toContain("confirm");
  },
};

/** The page says so, and tries again later. Nobody has to do anything. */
export const TheMeetingsMarksDontSave: Story = {
  args: { meeting: long },
  beforeEach: () => {
    const stop = save.install();
    save.spy.mockImplementation(async () => jsonResponse({}, 503));
    return stop;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("The last marks from the meeting aren't saved yet.");
    await expect(canvas.getByText("0 here, 0 late, 1 absent, 3 not marked.")).toBeVisible();
  },
};

/** For trying the page without a meeting. What's marked is only in the browser. */
export const AMadeUpClass: Story = {
  render: () => <MadeUpClassView startsAt="2027-02-12T20:00:00.000Z" meeting={meeting} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Not connected yet.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Start the meeting" }));
    await expect(await canvas.findByText("Bo Chen came in")).toBeVisible();
    await waitFor(() => expect(canvas.getByText("2 here, 0 late, 1 absent, 5 not marked.")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Late for Bo Chen" }));
    await waitFor(() => expect(canvas.getByText("1 here, 1 late, 1 absent, 5 not marked.")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Late for Bo Chen" })).toHaveAttribute("aria-pressed", "false"));
    await expect(sent()).toEqual([]);
  },
};

/** An instructor sets when someone is late, and when a camera counts as off. */
export const WhatAMeetingMarks: Story = {
  render: () => <RulesCard rules={{ sectionId: "friday", lateAfter: 10, cameraShare: 75, mayChange: true }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const late = canvas.getByRole("spinbutton", { name: "Late after" });
    await userEvent.clear(late);
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Type 0 to 60 minutes");
    save.spy.mockImplementation(async () => jsonResponse({ ok: true }));
    await userEvent.type(late, "5");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Saved."));
    await expect(sent().at(-1)).toEqual({ sectionId: "friday", lateAfter: 5, cameraShare: 75 });
  },
};

export const WhatAMeetingMarksForATa: Story = {
  render: () => <RulesCard rules={{ sectionId: "friday", lateAfter: 10, cameraShare: 0, mayChange: false }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Late after 10 minutes. Cameras aren't marked./)).toBeVisible();
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};

/** Without an answer it can have been saved, so the page doesn't say that it wasn't. It offers to leave it only once it has the class again. */
export const NoAnswer: Story = {
  play: async ({ canvasElement }) => {
    save.spy.mockImplementation(async () => jsonResponse({}, 503));
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Here for Ana Lima" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("We can't reach the platform, so that may not be saved.");
    await expect(canvas.queryByRole("button", { name: "Leave it as it is for Ana Lima" })).toBeNull();
    save.spy.mockImplementation(async (_input, init) => (init?.body ? jsonResponse({}, 503) : jsonResponse({ sheet: now })));
    await userEvent.click(canvas.getByRole("button", { name: "Try again for Ana Lima" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Leave it as it is for Ana Lima" }));
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

export const AllClasses: Story = {
  render: () => {
    const one = (week: number, more = {}) => ({ id: `class-${week}`, week, startsAt: new Date(Date.UTC(2027, 0, 29 + (week - 1) * 7, 20)), inPerson: false, confirmed: false, marked: false, unmarked: 0, asked: 0, excusedAhead: 0, ...more });
    return <ClassListView sections={[{ slug: "friday", name: "Friday 3:00 PM" }, { slug: "tuesday", name: "Tuesday 6:30 PM" }]} section={{ slug: "friday", name: "Friday 3:00 PM" }} classes={[one(1, { confirmed: true, marked: true, unmarked: 1, asked: 1 }), one(2, { marked: true, inPerson: true }), one(3), one(4, { excusedAhead: 2 })]} rules={{ sectionId: "friday", lateAfter: 10, cameraShare: 75, mayChange: true }} now={new Date("2027-02-19T19:10:00Z")} madeUp />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Try a made-up class" })).toBeVisible();
    await expect(canvas.getAllByRole("listitem").map((row) => /Confirmed, 1 not marked|Not confirmed yet|Not marked|Coming up/.exec(row.textContent ?? "")?.[0])).toEqual(["Confirmed, 1 not marked", "Not confirmed yet", "Not marked", "Coming up"]);
    await expect(canvas.getByText("1 asked to be excused")).toBeVisible();
    // Its marks can start an hour before.
    await expect(within(canvas.getAllByRole("listitem")[3]!).getByText("Now")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "How marking works" })).toHaveAttribute("href", "/docs/marking-attendance");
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

/** "Spin again" is for someone else, and isn't there when nobody else is left. */
export const SpinningAgain: Story = {
  render: () => <WheelView classId="class-3" week={3} people={["Ana", "Bo"].map((name) => ({ userId: name.toLowerCase(), name }))} pick={() => 0} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Spin" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Spin again" }, { timeout: 6000 }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Bo"), { timeout: 6000 });
    await userEvent.click(canvas.getByRole("button", { name: "Skip for now" }));
    await userEvent.click(canvas.getByRole("button", { name: "Spin" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Ana"), { timeout: 6000 });
    await expect(canvas.queryByRole("button", { name: "Spin again" })).toBeNull();
  },
};

/** Whoever took part in the class's own tab comes off the wheel. Offline it stays as it is, and still spins. */
export const TheWheelComesBack: Story = {
  render: () => <WheelView classId="class-3" week={3} people={["Ana", "Bo", "Cy"].map((name) => ({ userId: name.toLowerCase(), name }))} pick={() => 1} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const here = (name: string, tookPart = false) => person(name, { state: "HERE", tookPart });
    save.spy.mockImplementation(async () => jsonResponse({ sheet: { ...sheet, people: [here("Ana Lima", true), here("Bo Chen"), here("Cy Patel")] } }));
    comeBack();
    await waitFor(() => expect(canvas.getByText("On the wheel: Bo, Cy.")).toBeInTheDocument());
    save.spy.mockImplementation(async () => Promise.reject(new TypeError("offline")));
    await userEvent.click(canvas.getByRole("button", { name: "Spin" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Cy"), { timeout: 6000 });
    await expect(routerMock.refresh).not.toHaveBeenCalled();
  },
};

const missed: OwnClass = { id: "class-2", week: 2, startsAt: new Date("2027-02-05T20:00:00Z"), inPerson: false, outcome: "unexcused", excusedAhead: false, reason: "", ask: null, confirmed: true, cameraShare: null };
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
    await expect(await canvas.findByText("Your request is sent.")).toBeVisible();
  },
};

/** Someone said no just before the fellow took it back. The no is what they read, and hear. */
export const RefusedWhileTakingItBack: Story = {
  render: function Refused() {
    const [ask, setAsk] = useState<NonNullable<Mark["ask"]>>({ ...asked, reason: "" });
    return (
      <>
        <button type="button" onClick={() => setAsk({ ...ask, status: "DECLINED" })}>
          The page gets newer
        </button>
        <AskAboutClass classId="class-3" userId="maya" startsAt={new Date("2027-02-12T20:00:00Z")} camera={false} ask={ask} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    save.spy.mockImplementation(async () => jsonResponse({ asked: false }));
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Take back my request for Friday, February 12" }));
    await expect(await canvas.findByText("Your request is taken back.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "The page gets newer" }));
    await expect(canvas.queryByText("Your request is taken back.")).toBeNull();
    await expect(canvas.getByRole("status")).toHaveTextContent("Your request wasn't approved.");
    await waitFor(() => expect(canvas.getByRole("status")).toHaveFocus());
  },
};

/** On a track without the ladder, nothing is said about promotions. */
export const OnlyAttendance: Story = {
  render: () => <WaitingBox userId="maya" now={new Date("2027-02-13T00:00:00Z")} waiting={{ ladder: false, classes: [missed], missing: [], late: [] }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("heading", { name: "1 class isn't excused" })).toBeVisible();
    await expect(canvasElement).not.toHaveTextContent(/promotion/i);
  },
};
