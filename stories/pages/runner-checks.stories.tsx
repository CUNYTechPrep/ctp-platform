import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { RunnerChecks } from "@/app/design-system/code-runner/checks/runner-checks";
import type { CheckOptions, CheckReport, CheckResult } from "@/lib/runner/checks";

// Storybook has no /runner/frame, so these play back a made-up report.
const results: CheckResult[] = [
  { name: "TypeScript: the starting code runs", ok: true, detail: "finished" },
  { name: "Python: a typo shows its line", ok: false, detail: "no line" },
];
const report = (shown: CheckResult[]): CheckReport => ({ browser: "Storybook", results: shown, timings: [{ name: "Python, first load", ms: 3_000 }] });

const runChecks = fn<(options?: CheckOptions) => Promise<CheckReport>>();

const meta = {
  title: "Pages/RunnerChecks",
  component: RunnerChecks,
  args: { loadChecks: async () => runChecks },
  beforeEach: () => {
    runChecks.mockReset();
  },
} satisfies Meta<typeof RunnerChecks>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotStarted: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent("Not started");
    await expect(runChecks).not.toHaveBeenCalled();
  },
};

/** Results show as they arrive, and a person never gets the check that fills the memory. */
export const Running: Story = {
  play: async ({ canvasElement }) => {
    let finish: (value: CheckReport) => void = () => {};
    runChecks.mockImplementation(({ onResult } = {}) => {
      onResult?.(results[0]!);
      return new Promise((resolve) => (finish = resolve));
    });
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run the checks" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Running: 1 done so far"));
    await expect(canvas.getByRole("button", { name: "Run the checks" })).toBeDisabled();
    await expect(runChecks).toHaveBeenCalledWith(expect.objectContaining({ memory: undefined }));
    finish(report([results[0]!]));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("All 1 checks passed"));
  },
};

export const SomeFailed: Story = {
  play: async ({ canvasElement }) => {
    runChecks.mockImplementation(async ({ onResult } = {}) => {
      for (const result of results) onResult?.(result);
      return report(results);
    });
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run the checks" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("1 of 2 checks failed"));
    await expect(canvas.getByText("Python, first load")).toBeVisible();
  },
};

export const CouldNotStart: Story = {
  play: async ({ canvasElement }) => {
    runChecks.mockRejectedValue(new Error("offline"));
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Run the checks" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("couldn't start"));
    await expect(canvas.getByRole("button", { name: "Run the checks" })).toBeEnabled();
  },
};
