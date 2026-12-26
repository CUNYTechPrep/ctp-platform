import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { CodeRunner } from "@/components/homework/code-runner";
import type { TestsRun } from "@/lib/homework/interview-state";
import type { Runner, RunInput } from "@/lib/runner/client";
import type { RunEvent } from "@/lib/runner/protocol";
import { SAMPLE_STARTER, SAMPLE_TESTS } from "@/lib/runner/sample";

// Storybook has no /runner/frame, so these stories play back what the real
// runner sends. The real one is checked in Chrome, Firefox and Safari by
// /design-system/code-runner/checks.
const sent = fn<(input: RunInput) => void>();
const warmed = fn<(language: string) => void>();
const onTests = fn<(run: TestsRun | null) => void>();

function playback(events: RunEvent[]): () => Runner {
  return () => ({
    warm: warmed,
    dispose: () => {},
    run(input, onEvent) {
      sent(input);
      let stop = () => {};
      const ended = new Promise<Extract<RunEvent, { type: "ended" }>["end"]>((resolve) => {
        stop = () => {
          onEvent({ type: "ended", end: { status: "stopped" } });
          resolve({ status: "stopped" });
        };
        setTimeout(() => {
          for (const event of events) onEvent(event);
          const last = events.at(-1);
          if (last?.type === "ended") resolve(last.end);
        }, 0);
      });
      return { ended, stop: () => stop() };
    },
  });
}

const passed = (index: number, got: string): RunEvent => ({ type: "test-finished", index, result: { status: "passed", got, expected: got } });
const ALL_PASS: RunEvent[] = [{ type: "started" }, passed(0, `"Benjamin"`), passed(1, `"Dee"`), passed(2, "null"), { type: "ended", end: { status: "finished" } }];

const meta = {
  title: "Homework/CodeRunner",
  component: CodeRunner,
  args: { initialDrafts: SAMPLE_STARTER, tests: SAMPLE_TESTS, onTests },
  decorators: [
    (Story) => (
      <div className="max-w-3xl">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    sent.mockClear();
    warmed.mockClear();
    onTests.mockClear();
  },
} satisfies Meta<typeof CodeRunner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fresh: Story = {
  tags: ["!design-system"],
  args: { makeRunner: playback([]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("Press Run to see what your code prints");
    await expect(canvas.getAllByText("Not run")).toHaveLength(3);
  },
};

// Switching languages keeps both drafts, starts Python early, and runs the draft that is showing.
export const SwitchesLanguage: Story = {
  tags: ["!design-system"],
  args: { makeRunner: playback([{ type: "ended", end: { status: "finished" } }]), onChange: fn() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = () => canvas.getByRole("textbox", { name: "Your code" });
    await waitFor(() => expect(box()).toHaveTextContent("function longestName"));
    await userEvent.click(box());
    await userEvent.keyboard("// mine");
    await waitFor(() => expect(box()).toHaveTextContent("// mine"));

    await userEvent.click(canvas.getByRole("button", { name: "Python" }));
    await waitFor(() => expect(box()).toHaveTextContent("def longest_name"));
    await expect(box()).not.toHaveTextContent("// mine");
    await expect(warmed).toHaveBeenCalledWith("python");
    await userEvent.click(canvas.getByRole("button", { name: "Run" }));
    await expect(sent).toHaveBeenLastCalledWith(expect.objectContaining({ language: "python", code: SAMPLE_STARTER.python, tests: undefined }));

    await userEvent.click(canvas.getByRole("button", { name: "TypeScript" }));
    await waitFor(() => expect(box()).toHaveTextContent("// mine"));
  },
};

export const TestsMixed: Story = {
  parameters: { about: "Press Run tests. The result is played back, whatever the code says: one passes, one fails and one stops with an error." },
  args: {
    makeRunner: playback([
      { type: "loading" },
      { type: "started" },
      { type: "output", stream: "out", text: "null\n" },
      passed(0, `"Benjamin"`),
      { type: "test-finished", index: 1, result: { status: "failed", got: `"Eli"`, expected: `"Dee"` } },
      { type: "test-finished", index: 2, result: { status: "error", expected: "null", error: { message: "TypeError: Cannot read properties of undefined (reading 'length')", line: 6 } } },
      { type: "ended", end: { status: "finished" } },
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run tests" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("1 of 3 tests pass."));
    await expect(sent).toHaveBeenCalledWith(expect.objectContaining({ tests: SAMPLE_TESTS }));
    await expect(canvas.getByText("Got")).toBeVisible();
    await expect(canvas.getByText(/^Line 6: TypeError/)).toBeVisible();
    await expect(canvas.getByText("Why this one: the first one stays.")).toBeVisible();
  },
};

export const AllTestsPass: Story = {
  parameters: { about: "Press Run tests. The result is played back, whatever the code says: all three pass." },
  args: { makeRunner: playback(ALL_PASS) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run tests" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("3 of 3 tests pass."));
    await waitFor(() => expect(onTests).toHaveBeenLastCalledWith({ passed: 3, total: 3 }));
    // After a change it doesn't hold anymore.
    await userEvent.click(canvas.getByRole("textbox", { name: "Your code" }));
    await userEvent.keyboard("//");
    await waitFor(() => expect(onTests).toHaveBeenLastCalledWith(null));
  },
};

// The code itself never ended, so no test ever started and none of them is to blame.
export const OutOfTimeBeforeTheTests: Story = {
  parameters: { about: "Press Run tests. The result is played back, whatever the code says: the code never ends, so no test starts." },
  args: { makeRunner: playback([{ type: "started" }, { type: "ended", end: { status: "timeout" } }]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run tests" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Stopped after 5 seconds"));
    await expect(canvas.getAllByText("Not run")).toHaveLength(3);
    await waitFor(() => expect(onTests).toHaveBeenLastCalledWith({ passed: 0, total: 3 }));
    await expect(canvas.queryByText("Out of time")).toBeNull();
  },
};

// The second test never finished, so it ran out of time and the third never started.
export const TestOutOfTime: Story = {
  parameters: { about: "Press Run tests. The result is played back, whatever the code says: the second test never ends." },
  args: { makeRunner: playback([{ type: "started" }, passed(0, `"Benjamin"`), { type: "test-started", index: 1 }, { type: "ended", end: { status: "timeout" } }]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run tests" }));
    await waitFor(() => expect(canvas.getByText("Out of time")).toBeVisible());
    await expect(canvas.getByText("Not run")).toBeVisible();
  },
};

export const EndlessPrinting: Story = {
  parameters: { about: "Press Run. The output is played back: it prints too much, so the rest is cut off." },
  args: {
    tests: undefined,
    makeRunner: playback([
      { type: "started" },
      { type: "output", stream: "out", text: Array.from({ length: 1_000 }, (_, i) => `line ${i}\n`).join("") },
      { type: "output-limit" },
      { type: "ended", end: { status: "timeout" } },
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Stopped after 5 seconds"));
    await expect(canvas.getByText(/Only the first 1,000 lines are shown/)).toBeVisible();
  },
};

export const StopWhileRunning: Story = {
  parameters: { about: "Press Run tests. It goes on until you press Stop." },
  args: { makeRunner: playback([{ type: "started" }, { type: "output", stream: "err", text: "careful\n" }]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Running."));
    await expect(canvas.getByRole("button", { name: "Run" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Stopped."));
    await expect(canvas.getByRole("button", { name: "Run" })).toBeEnabled();
  },
};

export const RunnerUnavailable: Story = {
  parameters: { about: "Press Run tests. The runner can't be loaded, and it says what to do." },
  args: { makeRunner: playback([{ type: "loading" }, { type: "ended", end: { status: "unavailable", reason: "Loading took too long" } }]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Your code is still here"));
  },
};

export const TestsFolded: Story = {
  parameters: { about: "The tests start closed. Open them, or press Run tests." },
  args: { testsFolded: true, makeRunner: playback(ALL_PASS) },
};

export const ReadOnlyForStaff: Story = {
  parameters: { about: "What a TA sees. They can run the code and not change it." },
  args: { readOnly: true, label: "Maya's code", makeRunner: playback(ALL_PASS) },
};
