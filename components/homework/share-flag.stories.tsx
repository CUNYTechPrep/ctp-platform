import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { ShareFlag } from "@/components/homework/share-flag";

const onSend = fn<(submissionId: string, note: string | null) => Promise<string | null>>();

const meta = {
  title: "Homework/ShareFlag",
  component: ShareFlag,
  args: { submissionId: "work", fellow: "Maya Okafor", note: null, onSend },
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
    await userEvent.click(canvas.getByRole("button", { name: "Flag to share in class" }));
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
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Flag to share in class" }));
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("work", ""));
  },
};

export const Flagged: Story = {
  args: { note: "Walk us through your loop." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("Flagged to share in class.");
    await expect(canvas.getByRole("button", { name: "Save the note" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Take the flag off" }));
    const ask = within(await within(document.body).findByRole("dialog", { name: "Take the flag off?" }));
    await expect(ask.getByText("This deletes your note for Maya Okafor too. Nobody can bring it back.")).toBeInTheDocument();
    await expect(onSend).not.toHaveBeenCalled();
    await userEvent.click(ask.getByRole("button", { name: "Take it off" }));
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("work", null));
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
    await userEvent.click(canvas.getByRole("button", { name: "Flag to share in class" }));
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
    await userEvent.click(canvas.getByRole("button", { name: "Flag to share in class" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("wasn't saved"));
    await expect(canvas.getByLabelText("Note for Fellow")).toHaveValue("Your drawing");
  },
};

/** A link asks before it takes a note away that isn't saved. */
export const LeavingWithANote: Story = {
  render: (args) => (
    <div className="grid gap-4">
      <a href="/homework/share" className="text-link underline" onClick={(event) => (event.preventDefault(), routerMock.push("/homework/share"))}>
        Flagged to share
      </a>
      <ShareFlag {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    const canvas = within(canvasElement);
    const away = canvas.getByRole("link", { name: "Flagged to share" });
    await userEvent.click(away);
    await expect(ask).not.toHaveBeenCalled();
    await expect(routerMock.push).toHaveBeenCalledTimes(1);
    await userEvent.type(canvas.getByLabelText("Note for Fellow"), "Your loop");
    await userEvent.click(away);
    await expect(ask).toHaveBeenCalledTimes(1);
    await expect(routerMock.push).toHaveBeenCalledTimes(1);
    await userEvent.click(canvas.getByRole("button", { name: "Flag to share in class" }));
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    await userEvent.click(away);
    await expect(ask).toHaveBeenCalledTimes(1);
    await expect(routerMock.push).toHaveBeenCalledTimes(2);
    ask.mockRestore();
  },
};
