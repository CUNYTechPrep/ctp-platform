import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { DrawingDemo, HintsDemo, InterviewerDemo, OneChatDemo } from "@/components/docs/demos";
import { DemoPlayer } from "@/components/docs/demo-player";

/** Demos on the help pages never reach a server, so any request at all fails the story. */
const noRequests = fn(() => Promise.reject(new Error("A demo made a request.")));

const meta = {
  title: "Docs/Demos",
  component: HintsDemo,
  beforeEach: () => {
    noRequests.mockClear();
    const spies = [spyOn(window, "fetch").mockImplementation(noRequests), spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => void noRequests()), spyOn(navigator, "sendBeacon").mockImplementation(() => (void noRequests(), false))];
    return () => spies.forEach((spy) => spy.mockRestore());
  },
} satisfies Meta<typeof HintsDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Presses Next step until every step is done. */
async function stepThrough(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  // The first list is the steps. The scene can have lists of its own.
  const steps = within(canvas.getAllByRole("list")[0]!).getAllByRole("listitem").length;
  for (let done = 1; done <= steps; done += 1) {
    await userEvent.click(canvas.getByRole("button", { name: "Next step" }));
    await waitFor(() => expect(canvas.getAllByText("Done:")).toHaveLength(done), { timeout: 5_000 });
  }
  await expect(canvas.getByRole("button", { name: "Next step" })).toBeDisabled();
  return canvas;
}

const neverAsked = () => expect(noRequests).not.toHaveBeenCalled();

export const Hints: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await stepThrough(canvasElement);
    await waitFor(() => expect(canvas.getByText(/^Hint 2 of 4/)).toBeInTheDocument(), { timeout: 3_000 });
    await neverAsked();
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    await expect(canvas.queryByText(/^Hint 1 of 4/)).toBeNull();
  },
};

export const Drawing: Story = {
  render: () => <DrawingDemo />,
  play: async ({ canvasElement }) => {
    const canvas = await stepThrough(canvasElement);
    await waitFor(() => expect(canvas.getByText("Arrow: books.shelf_id to shelves.id")).toBeInTheDocument(), { timeout: 3_000 });
    await neverAsked();
  },
};

export const Interviewer: Story = {
  render: () => <InterviewerDemo />,
  play: async ({ canvasElement }) => {
    const kept = JSON.stringify(localStorage);
    const canvas = await stepThrough(canvasElement);
    await waitFor(() => expect(canvas.getByText(/^That's both of my questions/)).toBeInTheDocument(), { timeout: 3_000 });
    await neverAsked();
    // A real chat is kept in the browser. This one isn't.
    await expect(JSON.stringify(localStorage)).toBe(kept);
  },
};

export const OneChat: Story = {
  render: () => <OneChatDemo />,
  play: async ({ canvasElement }) => {
    const kept = JSON.stringify(localStorage);
    const canvas = await stepThrough(canvasElement);
    await waitFor(() => expect(within(canvas.getByRole("group", { name: /^Example diagram/ })).getByText("books")).toBeInTheDocument(), { timeout: 3_000 });
    await neverAsked();
    await expect(JSON.stringify(localStorage)).toBe(kept);
  },
};

/** Plays by itself once it's asked to, and Pause stops it where it is. */
export const PlayAndPause: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const answer = canvas.getByLabelText<HTMLTextAreaElement>("Your answer");
    await expect(answer).toHaveValue("");
    await userEvent.click(canvas.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(answer.value.length).toBeGreaterThan(3));
    await userEvent.click(canvas.getByRole("button", { name: "Pause" }));
    const stopped = answer.value;
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(answer).toHaveValue(stopped);
    await userEvent.click(canvas.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(canvas.getByText(/^Hint 1 of 4/)).toBeInTheDocument(), { timeout: 10_000 });
    // The keyboard never lands in the example.
    await expect(answer.closest("[inert]")).not.toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Pause" }));
  },
};

/** Someone who asked for less motion gets the steps, and nothing that moves by itself. */
export const LessMotion: Story = {
  beforeEach: () => {
    const real = window.matchMedia.bind(window);
    const spy = spyOn(window, "matchMedia").mockImplementation((query) => (query.includes("reduced-motion") ? ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList) : real(query)));
    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Play" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Next step" }));
    await waitFor(() => expect(canvas.getByLabelText<HTMLTextAreaElement>("Your answer").value).toMatch(/wins\.$/));
  },
};

/** A button that isn't there anymore says so, and doesn't pretend. */
export const LostItsPlace: Story = {
  render: () => <DemoPlayer title="Broken" steps={[{ says: "Press something that's gone.", press: "Gone" }]} scene={() => <p>Nothing to press.</p>} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Next step" }));
    await expect(await canvas.findByRole("alert", {}, { timeout: 7_000 })).toHaveTextContent("lost its place");
    await expect(canvas.queryByText("Done:")).toBeNull();
  },
};
