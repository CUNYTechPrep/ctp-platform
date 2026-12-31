import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { Tour } from "../../components/tours/tour";
import type { Runner } from "../../lib/runner/client";
import type { RunEvent } from "../../lib/runner/protocol";
import { PRACTICE } from "../../lib/tours/practice";
import { PLATFORM_STEPS, type StepId, type PlatformPage } from "../../lib/tours/steps";

const page: PlatformPage = {
  tour: "PLATFORM",
  steps: [...PLATFORM_STEPS],
  done: [],
  turnedIn: null,
  profile: { picture: false, visibility: "PLATFORM" },
  classOf: { week: 3, choices: [{ id: "2", text: "Friday, February 5 at 3:00 PM" }, { id: "3", text: "Friday, February 12 at 3:00 PM" }, { id: "4", text: "Friday, February 19 at 3:00 PM" }] },
  levels: [{ id: "3", text: "You give clear specs and context, then check the result" }, { id: "1", text: "You try things with the agent and ask why its code works" }, { id: "4", text: "You shape how the team works with agents" }, { id: "2", text: "You use the agent on scoped tasks and read what it writes before you keep it" }],
};
const api = createFetchStub(() => jsonResponse({}));
const calls = () => (api.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as { step?: StepId; answer?: string });
const RIGHT: Partial<Record<StepId, string>> = { syllabus: "3", level: "2" };
const answering = (first: PlatformPage) => () => {
  let { done } = first;
  const stop = api.install();
  api.spy.mockImplementation(async (_url, init) => {
    const { step, answer } = JSON.parse(String(init?.body)) as { step: StepId; answer?: string };
    if (RIGHT[step] && RIGHT[step] !== answer) return jsonResponse({ error: "validation", message: "That's another class. Open the syllabus and pick the week on the line at the top." }, 422);
    done = [...done, step];
    return jsonResponse({ page: { ...first, done, turnedIn: done.length === PLATFORM_STEPS.length ? "Saturday, January 30 at 1:00 PM" : null } });
  });
  return stop;
};
const failsOnce: RunEvent[] = [
  { type: "started" },
  ...PRACTICE.tests.tests.map((_, index): RunEvent => ({ type: "test-finished", index, result: index === 2 ? { status: "failed", got: "3", expected: "2" } : { status: "passed", got: "", expected: "" } })),
  { type: "ended", end: { status: "finished" } },
];
/** Ends every run at once, with the last test not passing. */
const makeRunner = (): Runner => ({
  warm: () => {},
  dispose: () => {},
  run: (_input, onEvent) => {
    setTimeout(() => failsOnce.forEach(onEvent), 0);
    return { ended: Promise.resolve({ status: "finished" }), stop: () => {} };
  },
});

const meta = { title: "Pages/Platform tour", component: Tour, args: { itemId: "tour", userId: "maya", first: page, excuse: null, makeRunner }, parameters: { pathname: "/homework/week/1/platform-tour" }, beforeEach: answering(page) } satisfies Meta<typeof Tour>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Start: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("0 of 6 done. It saves as you go, and the last one turns it in.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Open the syllabus" })).toHaveAttribute("href", "/class-docs");
  },
};

/** Every stop. The last step turns it in. */
export const ToTheEnd: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Run tests" }));
    await waitFor(() => expect(canvas.getByText("You ran the tests.")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "It's how I want it, without a picture" }));
    await waitFor(() => expect(canvas.getByText(/^2 of 6 done/)).toBeVisible());
    const syllabus = within(canvas.getByRole("region", { name: "The syllabus" }));
    await userEvent.click(syllabus.getByRole("radio", { name: "Friday, February 5 at 3:00 PM" }));
    await userEvent.click(syllabus.getByRole("button", { name: "Check" }));
    await expect(await syllabus.findByRole("alert")).toHaveTextContent("That's another class.");
    await userEvent.click(syllabus.getByRole("radio", { name: "Friday, February 12 at 3:00 PM" }));
    await userEvent.click(syllabus.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(canvas.getByRole("region", { name: "The syllabus , done" })).toBeVisible());
    // The button is gone, so the keyboard goes on from the title.
    await waitFor(() => expect(canvas.getByRole("heading", { name: "The syllabus , done" })).toHaveFocus());
    await userEvent.click(canvas.getByRole("button", { name: "Give me a hint" }));
    await expect(canvas.getByText(/Which words can a seat have, apart from taken\?/)).toBeVisible();
    await waitFor(() => expect(canvas.getByText(/Which words can a seat have, apart from taken\?/)).toHaveFocus());
    await userEvent.type(canvas.getByRole("textbox", { name: "Ask the interviewer something" }), "Does a broken seat count?");
    await userEvent.click(canvas.getByRole("button", { name: "Ask" }));
    await expect(within(canvas.getByRole("log")).getByText(/Nobody can sit in a broken seat/)).toBeVisible();
    await waitFor(() => expect(canvas.getByText(/^5 of 6 done/)).toBeVisible());
    await userEvent.click(canvas.getByRole("radio", { name: /^You use the agent on scoped tasks/ }));
    await userEvent.click(within(canvas.getByRole("region", { name: "Your advancement" })).getByRole("button", { name: "Check" }));
    await waitFor(() => expect(canvas.getByText("That's the whole tour. It was turned in Saturday, January 30 at 1:00 PM.")).toBeVisible());
    // What they asked stays in the browser.
    await expect(JSON.stringify(calls())).not.toContain("broken");
  },
};

/** The platform doesn't answer. What they did can be pressed again. */
export const NoAnswer: Story = {
  beforeEach: () => {
    const stop = api.install();
    api.spy.mockImplementation(async () => Promise.reject(new TypeError("offline")));
    return stop;
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "It's how I want it, without a picture" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("The platform can't be reached right now.");
    await expect(canvas.getByRole("button", { name: "It's how I want it, without a picture" })).toHaveAttribute("aria-disabled", "false");
  },
};
/** The hint is open already, so there's another button to save that. */
export const HintNotSaved: Story = {
  play: async ({ canvas }) => {
    api.spy.mockImplementationOnce(async () => jsonResponse({ message: "The platform can't be reached right now." }, 503));
    await userEvent.click(canvas.getByRole("button", { name: "Give me a hint" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Save that I opened it" }));
    await expect(await canvas.findByText("1 of 6 done. It saves as you go, and the last one turns it in.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Save that I opened it" })).toBeNull();
    await expect(calls().map(({ step }) => step)).toEqual(["hint", "hint"]);
  },
};
export const AllDone: Story = {
  args: { first: { ...page, done: [...PLATFORM_STEPS], turnedIn: "Saturday, January 30 at 1:00 PM", profile: { picture: true, visibility: "PUBLIC" } } },
  // Nothing takes the keyboard when the page opens.
  play: async () => { await expect(document.body).toHaveFocus(); },
};
/** Too few class dates to ask about one, and nothing about levels. */
export const FewerSteps: Story = { args: { first: { ...page, steps: PLATFORM_STEPS.filter((step) => step !== "level"), classOf: null } } };
/** What a TA or an instructor sees. */
export const Looking: Story = {
  args: { looking: true },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "It's how I want it" }));
    await userEvent.click(canvas.getByRole("button", { name: "Give me a hint" }));
    await expect(calls()).toEqual([]);
  },
};
