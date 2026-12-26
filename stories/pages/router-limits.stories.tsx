import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, within } from "storybook/test";

import { LimitsView } from "@/app/admin/tokens/limits-form";
import type { RouterLimit } from "@/lib/ai/limit-names";

const meta = { title: "Pages/RouterLimits", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const limit = (name: RouterLimit["name"], more: Partial<RouterLimit> = {}): RouterLimit => ({ name, value: 3, standard: 3, set: false, max: 30, unit: "usd", period: "month", ...more });
const limits = [limit("code", { value: 10, standard: 10, max: 90 }), limit("claude", { value: 3, standard: 3, max: 30, period: "hour" }), limit("vision", { value: null, standard: null }), limit("image", { value: 4, standard: 3, set: true, max: 40 }), limit("speak", { value: 4000, standard: 4000, max: 50_000, unit: "credits" })];

/** Only the boxes that changed are sent. An empty one goes back to the default. */
export const Limits: Story = {
  render: () => <LimitsView use={{ state: "ok", limits }} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(async () => new Response('{"ok":true}'));
    const canvas = within(canvasElement);
    const save = canvas.getByRole("button", { name: "Save limits" });
    try {
      await expect(save).toBeDisabled();
      await expect(canvas.getByLabelText("Making images")).toHaveValue("4");
      await expect(canvas.getByLabelText("Claude Code")).toHaveValue("");
      await expect(canvas.getByLabelText("Claude Code")).toHaveAccessibleDescription("dollars a month Default: $10.00");
      await expect(canvas.getByLabelText("Looking at images")).toHaveAccessibleDescription("dollars a month Default: no limit of its own");
      await userEvent.type(canvas.getByLabelText("Speech"), "10.5");
      await expect(canvas.getByLabelText("Speech")).toHaveAccessibleDescription("credits a month Type a whole number.");
      await expect(save).toBeDisabled();
      await userEvent.clear(canvas.getByLabelText("Speech"));
      await userEvent.type(canvas.getByLabelText("Claude Code"), "91");
      await expect(canvas.getByLabelText("Claude Code")).toBeInvalid();
      await userEvent.clear(canvas.getByLabelText("Claude Code"));
      await userEvent.type(canvas.getByLabelText("Claude Code"), "7.5");
      await userEvent.clear(canvas.getByLabelText("Making images"));
      await userEvent.click(save);
      await expect(send).toHaveBeenCalledWith("/api/admin/router-limits", expect.objectContaining({ method: "PUT", body: JSON.stringify({ limits: { code: 7.5, image: null } }) }));
    } finally {
      send.mockRestore();
    }
  },
};

/** What holds now is there in words, also what staff didn't set. */
export const Now: Story = {
  render: () => <LimitsView use={{ state: "ok", limits: [limit("code", { value: 8, standard: 8 }), limit("claude", { value: 0.8, standard: 0.8, period: "hour" }), limit("vision", { value: null, standard: null }), limit("image", { value: 4, standard: 3, set: true }), limit("embed", { value: 0, standard: 1.5, set: true }), limit("speak", { value: 9000, standard: 9000, max: 120_000, unit: "credits" })] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("term").map((term) => term.parentElement!.textContent)).toEqual(["Claude Code$8.00 a monthDefault", "Claude models, all together$0.80 an hourDefault", "Looking at imagesNo limit of its ownDefault", "Making images$4.00 a monthSet by staff. Default: $3.00", "EmbeddingsTurned offSet by staff. Default: $1.50", "Speech9,000 credits a monthDefault"]);
    await expect(canvas.getByText(/still stop at the hourly limit/)).toBeVisible();
  },
};

export const NotSetUp: Story = { render: () => <LimitsView use={{ state: "off" }} /> };
export const NoAnswer: Story = { render: () => <LimitsView use={{ state: "unavailable" }} /> };
