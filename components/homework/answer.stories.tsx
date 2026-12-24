import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { Answer } from "@/components/homework/answer";
import type { Send } from "@/lib/homework/draft-saver";
import { SAMPLE_STARTER, SAMPLE_TESTS } from "@/lib/runner/sample";

const send = fn<Send>();
const makeRunner = () => ({ warm: () => {}, dispose: () => {}, run: () => ({ ended: new Promise<never>(() => {}), stop: () => {} }) });

const meta = {
  title: "Homework/Answer",
  component: Answer,
  args: { itemId: "sample", versionId: "sample-1", userId: "me", updatedAt: null, mode: "work", code: null, body: "", maxLength: 50_000, send, makeRunner },
  decorators: [
    (Story) => (
      <div className="max-w-3xl">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    send.mockReset();
    send.mockResolvedValue({ updatedAt: "2027-02-01T12:00:00.000Z" });
  },
} satisfies Meta<typeof Answer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Writing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your answer"), "The desk gets a note.");
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Saved"), { timeout: 4000 });
    await expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ body: "The desk gets a note.", expectedUpdatedAt: null }));
  },
};

export const Code: Story = {
  args: { code: { drafts: SAMPLE_STARTER, tests: SAMPLE_TESTS, language: "typescript", testsFolded: false } },
};

/** Another tab saved something newer. */
export const Behind: Story = {
  args: { body: "An older answer" },
  play: async ({ canvasElement }) => {
    send.mockResolvedValue({ status: 409 });
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your answer"), "!");
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("somewhere else"), { timeout: 4000 });
    await expect(canvas.getByRole("button", { name: "Reload" })).toBeVisible();
    await expect(canvas.getByLabelText("Your answer")).toHaveValue("An older answer!");
  },
};

/** Turned in, and past due. */
export const Closed: Story = {
  args: { mode: "closed", body: "The desk gets a note, and someone walks to the shelf." },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByLabelText("Your answer")).toHaveAttribute("readonly");
  },
};
