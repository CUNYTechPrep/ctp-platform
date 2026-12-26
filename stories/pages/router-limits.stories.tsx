import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, within } from "storybook/test";

import { LimitsView } from "@/app/admin/tokens/limits-form";
import type { RouterLimit } from "@/lib/ai/limit-names";

const meta = { title: "Pages/RouterLimits", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const limit = (name: RouterLimit["name"], more: Partial<RouterLimit> = {}): RouterLimit => ({ name, value: 1, standard: 1, set: false, max: 20, unit: "usd", period: "month", ...more });
const limits = [limit("code", { value: 5, standard: 5, max: 100 }), limit("claude", { value: 0.5, standard: 0.5, max: 10, period: "hour" }), limit("vision", { value: null, standard: null }), limit("image", { value: 3, standard: 2, set: true, max: 50 }), limit("speak", { value: 6000, standard: 6000, max: 120_000, unit: "credits" })];

/** Only the boxes that changed are sent. An empty one goes back to the default. */
export const Limits: Story = {
  render: () => <LimitsView use={{ state: "ok", limits }} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(async () => new Response('{"ok":true}'));
    const canvas = within(canvasElement);
    const save = canvas.getByRole("button", { name: "Save limits" });
    try {
      await expect(save).toBeDisabled();
      await expect(canvas.getByLabelText("Making images")).toHaveValue("3");
      await expect(canvas.getByLabelText("Claude Code")).toHaveValue("");
      await expect(canvas.getByLabelText("Claude Code")).toHaveAccessibleDescription("dollars a month Default: $5.00");
      await expect(canvas.getByLabelText("Looking at images")).toHaveAccessibleDescription("dollars a month Default: no limit of its own");
      await userEvent.type(canvas.getByLabelText("Speech"), "10.5");
      await expect(canvas.getByLabelText("Speech")).toHaveAccessibleDescription("credits a month Type a whole number.");
      await expect(save).toBeDisabled();
      await userEvent.clear(canvas.getByLabelText("Speech"));
      await userEvent.type(canvas.getByLabelText("Claude Code"), "101");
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

export const NotSetUp: Story = { render: () => <LimitsView use={{ state: "off" }} /> };
export const NoAnswer: Story = { render: () => <LimitsView use={{ state: "unavailable" }} /> };
