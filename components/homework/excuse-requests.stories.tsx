import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ExcuseRequests } from "@/components/homework/excuse-requests";
import type { ExcuseToRead } from "@/lib/homework/excuse-state";

const onAnswer = fn<(request: Pick<ExcuseToRead, "id" | "askedAt">, approve: boolean) => Promise<string | null>>();
const request = (id: string, status: ExcuseToRead["status"], fellow: string, reason: string): ExcuseToRead => ({ id, status, fellow, reason, week: 1, title: "Which plants are thirsty?", askedAt: "2027-02-04T12:00:00.000Z" });

const meta = {
  title: "Homework/ExcuseRequests",
  component: ExcuseRequests,
  args: {
    onAnswer,
    requests: [request("a", "ASKED", "Maya Okafor", "I was away for a family thing."), request("b", "APPROVED", "Theo Brandt", "My laptop was in for repair."), request("c", "DECLINED", "Ines Duarte", "I forgot.")],
  },
  beforeEach: () => {
    onAnswer.mockReset();
    onAnswer.mockResolvedValue(null);
  },
} satisfies Meta<typeof ExcuseRequests>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Approving is one press. Not approving asks first. */
export const Answers: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("I was away for a family thing.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Approve Maya Okafor, Which plants are thirsty?" }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ id: "a", askedAt: "2027-02-04T12:00:00.000Z" }), true));
    // An answer can still change.
    await userEvent.click(canvas.getByText("Answered (2)"));
    await userEvent.click(canvas.getByRole("button", { name: "Don't approve Theo Brandt, Which plants are thirsty?" }));
    const ask = within(await within(document.body).findByRole("dialog", { name: "Don't approve this for Theo Brandt?" }));
    await expect(onAnswer).toHaveBeenCalledTimes(1);
    await userEvent.click(ask.getByRole("button", { name: "Don't approve" }));
    await waitFor(() => expect(onAnswer).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b" }), false));
  },
};

export const NotSaved: Story = {
  play: async ({ canvasElement }) => {
    onAnswer.mockResolvedValue("Your answer wasn't saved. Try again in a moment.");
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Approve Maya Okafor, Which plants are thirsty?" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("Maya Okafor, Which plants are thirsty?: Your answer wasn't saved"));
  },
};

export const NobodyWaiting: Story = { args: { requests: [request("b", "APPROVED", "Theo Brandt", "My laptop was in for repair.")] } };
