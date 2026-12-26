import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, within } from "storybook/test";

import { LimitsView } from "@/app/admin/tokens/limits-form";
import type { RouterLimit, TokenLimit } from "@/lib/ai/limit-names";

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

const token = (name: TokenLimit["name"], more: Partial<TokenLimit> = {}): TokenLimit => ({ name, value: 1500, standard: 1500, set: false, min: 1000, max: 12_000, ...more });

/** The tokens of one request have a form of their own, and are saved by themselves. */
export const Tokens: Story = {
  render: () => <LimitsView use={{ state: "ok", limits, tokens: [token("prompt", { value: 80_000, standard: 60_000, set: true, max: 400_000 }), token("reply_code"), token("reply_generate")] }} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(async () => new Response('{"ok":true}'));
    const section = within(within(canvasElement).getByRole("region", { name: "Tokens in one request" }));
    const save = section.getByRole("button", { name: "Save token limits" });
    try {
      await expect(section.getAllByRole("term").map((term) => term.parentElement!.textContent)).toEqual(["One prompt80,000 tokensSet by staff. Default: 60,000 tokens", "A reply in Claude Code1,500 tokensDefault", "A reply in text1,500 tokensDefault"]);
      await expect(save).toBeDisabled();
      await userEvent.type(section.getByLabelText("A reply in text"), "0");
      await expect(section.getByLabelText("A reply in text")).toHaveAccessibleDescription("tokens Type a number from 1,000 to 12,000.");
      await expect(save).toBeDisabled();
      await userEvent.clear(section.getByLabelText("A reply in text"));
      await userEvent.type(section.getByLabelText("A reply in Claude Code"), "4000");
      await userEvent.clear(section.getByLabelText("One prompt"));
      await userEvent.click(save);
      await expect(send).toHaveBeenCalledWith("/api/admin/router-limits", expect.objectContaining({ method: "PUT", body: JSON.stringify({ tokens: { prompt: null, reply_code: 4000 } }) }));
    } finally {
      send.mockRestore();
    }
  },
};

export const NotSetUp: Story = { render: () => <LimitsView use={{ state: "off" }} /> };
export const NoAnswer: Story = { render: () => <LimitsView use={{ state: "unavailable" }} /> };
