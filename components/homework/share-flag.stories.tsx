import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ShareFlag } from "@/components/homework/share-flag";

const onSend = fn<(submissionId: string, note: string | null) => Promise<string | null>>();

const meta = {
  title: "Homework/ShareFlag",
  component: ShareFlag,
  args: { submissionId: "work", fellow: "Maya Okafor", note: null, week: 3, onSend },
  beforeEach: () => {
    onSend.mockReset();
    onSend.mockResolvedValue(null);
  },
} satisfies Meta<typeof ShareFlag>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotFlagged: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const note = canvas.getByLabelText("Note for Fellow");
    await expect(note).toHaveAccessibleDescription(/Maya Okafor sees the flag and this note/);
    await userEvent.type(note, " Walk us through your loop. ");
    await userEvent.click(canvas.getByRole("button", { name: "Flag to share" }));
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("work", "Walk us through your loop."));
  },
};

/** Homework for one section only stays there when its fellow moves, and they can't open it anymore. */
export const MovedAway: Story = {
  args: { left: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByLabelText("Note for Fellow")).toHaveAccessibleDescription(/Maya Okafor doesn't have this homework anymore, so they won't see the flag/);
  },
};

export const WithoutANote: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Flag to share" }));
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("work", ""));
  },
};

export const Flagged: Story = {
  args: { note: "Walk us through your loop." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("Flagged to share in Week 3's homework review.");
    await expect(canvas.getByRole("button", { name: "Save the note" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Take the flag off" }));
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("work", null));
  },
};

/** No review class covers this homework, so nobody should expect it in one. */
export const NoReviewCoversIt: Story = {
  args: { note: "", week: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent("Flagged to share. No homework review covers this one, so it's in the list under All.");
  },
};

/** The note can't change while it's being saved, so nothing they type gets lost. */
export const Saving: Story = {
  play: async ({ canvasElement }) => {
    let done = (_problem: string | null) => {};
    onSend.mockImplementation(() => new Promise((resolve) => (done = resolve)));
    const canvas = within(canvasElement);
    const note = canvas.getByLabelText("Note for Fellow");
    await userEvent.type(note, "Your loop");
    await userEvent.click(canvas.getByRole("button", { name: "Flag to share" }));
    await userEvent.type(note, " and more");
    await expect(note).toHaveValue("Your loop");
    done(null);
    await waitFor(() => expect(note).not.toHaveAttribute("readonly"));
  },
};

/** What they typed stays when it wasn't saved. */
export const NotSaved: Story = {
  play: async ({ canvasElement }) => {
    onSend.mockResolvedValue("That wasn't saved. Try again in a moment.");
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Note for Fellow"), "Your drawing");
    await userEvent.click(canvas.getByRole("button", { name: "Flag to share" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("wasn't saved"));
    await expect(canvas.getByLabelText("Note for Fellow")).toHaveValue("Your drawing");
  },
};
