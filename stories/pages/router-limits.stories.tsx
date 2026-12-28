import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { LimitsView } from "@/app/admin/tokens/limits-form";
import type { KeyPart, RouterLimit, TokenLimit } from "@/lib/ai/limit-names";

const meta = { title: "Pages/RouterLimits", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const limit = (name: RouterLimit["name"], more: Partial<RouterLimit> = {}): RouterLimit => ({ name, value: 3, standard: 3, set: false, max: 30, unit: "usd", period: "month", ...more });
const limits = [limit("code", { value: 10, standard: 10, max: 90 }), limit("claude", { value: 3, standard: 3, max: 30, period: "hour" }), limit("vision", { value: null, standard: null }), limit("image", { value: 4, standard: 3, set: true, max: 40 }), limit("speak", { value: 4000, standard: 4000, max: 50_000, unit: "credits" })];

const token = (name: TokenLimit["name"], more: Partial<TokenLimit> = {}): TokenLimit => ({ name, value: 1500, standard: 1500, set: false, min: 1000, max: 12_000, ...more });
const tokens = [token("prompt", { value: 80_000, standard: 60_000, set: true, max: 400_000 }), token("reply_code"), token("reply_generate")];
const rowsIn = (canvas: ReturnType<typeof within>, name: string) => within(canvas.getByRole("list", { name })).getAllByRole("listitem").map(({ textContent }) => textContent);

/** One list with what holds now and the boxes. Only what changed is sent, in one request, and after a look at the old and new amounts. */
export const Limits: Story = {
  render: () => <LimitsView use={{ state: "ok", limits, tokens }} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(async () => new Response('{"ok":true}'));
    const canvas = within(canvasElement);
    const screen = within(document.body);
    const save = canvas.getByRole("button", { name: "Save limits" });
    const box = (name: string) => canvas.getByRole("textbox", { name });
    try {
      await expect(save).toBeDisabled();
      await expect(box("Making images")).toHaveValue("4");
      await expect(box("Making images")).toHaveAccessibleDescription("dollars a month $4.00 a month Set by staff. The default is $3.00 a month.");
      await expect(box("Claude Code")).toHaveValue("");
      await expect(box("Claude Code")).toHaveAccessibleDescription("dollars a month $10.00 a month The default");
      await userEvent.type(box("Speech"), "10.5");
      await expect(box("Speech")).toHaveAccessibleDescription("credits a month 4,000 credits a month The default Type a whole number.");
      await userEvent.clear(box("Speech"));
      await userEvent.type(box("A reply in text"), "0");
      await expect(box("A reply in text")).toBeInvalid();
      await expect(canvas.getByText("Type a number from 1,000 to 12,000.")).toBeVisible();
      await expect(save).toBeDisabled();
      await userEvent.clear(box("A reply in text"));
      await userEvent.type(box("Claude Code"), "0");
      await userEvent.clear(box("Making images"));
      await userEvent.type(box("A reply in Claude Code"), "4000");
      await userEvent.click(save);
      const dialog = within(await screen.findByRole("dialog", { name: "Change these 3 limits?" }));
      await expect(dialog.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Claude Code$10.00 a monthchanges toTurned off", "Making images$4.00 a monthchanges to$3.00 a month, the default", "A reply in Claude Code1,500 tokenschanges to4,000 tokens"]);
      await expect(send).not.toHaveBeenCalled();
      await userEvent.click(dialog.getByRole("button", { name: "Back" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await expect(save).toHaveFocus();
      await userEvent.click(save);
      await expect(await screen.findByRole("button", { name: "Change" })).toBeDisabled();
      await userEvent.type(screen.getByRole("textbox", { name: "Why?" }), "More for finals");
      await userEvent.click(screen.getByRole("button", { name: "Change" }));
      await expect(send).toHaveBeenCalledExactlyOnceWith("/api/admin/router-limits", expect.objectContaining({ method: "PUT", body: JSON.stringify({ limits: { code: 0, image: null }, tokens: { reply_code: 4000 }, note: "More for finals" }) }));
      await waitFor(() => expect(canvas.getByRole("heading", { name: "Limits for each key" })).toHaveFocus());
    } finally {
      send.mockRestore();
    }
  },
};

/** When it didn't work, the dialog says why, and what they typed is still there. */
export const Refused: Story = {
  render: () => <LimitsView use={{ state: "ok", limits, tokens }} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(async () => new Response('{"message":"Nothing changed."}', { status: 422 }));
    const canvas = within(canvasElement);
    const screen = within(document.body);
    try {
      await userEvent.type(canvas.getByRole("textbox", { name: "Speech" }), "5000{Enter}");
      await expect(await screen.findByRole("button", { name: "Change" })).toBeDisabled();
      await userEvent.type(screen.getByRole("textbox", { name: "Why?" }), "More for finals");
      await userEvent.click(screen.getByRole("button", { name: "Change" }));
      await expect(await screen.findByRole("alert")).toHaveTextContent("Nothing changed.");
      await userEvent.click(screen.getByRole("button", { name: "Back" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await expect(canvas.getByRole("textbox", { name: "Speech" })).toHaveValue("5000");
    } finally {
      send.mockRestore();
    }
  },
};

/** What holds now is there in words, also what staff didn't set. A router without token limits has only the first group. */
export const Now: Story = {
  render: () => <LimitsView use={{ state: "ok", limits: [limit("code", { value: 8, standard: 8 }), limit("claude", { value: 0.8, standard: 0.8, period: "hour" }), limit("vision", { value: null, standard: null }), limit("image", { value: 4, standard: 3, set: true }), limit("embed", { value: 0, standard: 1.5, set: true })] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(rowsIn(canvas, "What a key can spend")).toEqual(["Claude Code$8.00 a monthThe defaultdollars a month", "Claude models, all together$0.80 an hourThe defaultdollars an hour", "Looking at imagesNo limit of its ownThe defaultdollars a month", "Making images$4.00 a monthSet by staff. The default is $3.00 a month.dollars a month", "EmbeddingsTurned offSet by staff. The default is $1.50 a month.dollars a month"]);
    await expect(canvas.getByText(/still stop at the hourly limit/)).toBeVisible();
    await expect(canvas.queryByRole("list", { name: "Tokens in one request" })).toBeNull();
  },
};

const keyParts: KeyPart[] = [{ name: "vision", used: 0, limit: null, unit: "usd", period: "month" }, { name: "code", used: 1, limit: 10, unit: "usd", period: "month" }, { name: "code", used: 2, limit: 10, unit: "usd", period: "month" }];
const withoutBoxes: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(rowsIn(canvas, "What a key can spend")).toEqual(["Claude Code$10.00 a month", "Looking at imagesNo limit of its own"]);
  await expect(canvas.queryByRole("textbox")).toBeNull();
  await expect(canvas.queryByRole("button")).toBeNull();
};
/** The same list without boxes, with what the keys say about their limits. */
export const NotSetUp: Story = { render: () => <LimitsView use={{ state: "off" }} keyParts={keyParts} />, play: withoutBoxes };
export const NoAnswer: Story = { render: () => <LimitsView use={{ state: "unavailable" }} keyParts={keyParts} />, play: withoutBoxes };
/** Without the keys either, only the reason is left. */
export const NothingKnown: Story = { render: () => <LimitsView use={{ state: "unavailable" }} /> };

/** A router that knows it says first what the limits would do. When all keys together don't fit, nothing can be saved. */
export const TooMuch: Story = {
  render: () => <LimitsView use={{ state: "ok", limits: [...limits, limit("claude_month", { value: 20, standard: null, set: true, max: 1000 })], tokens }} checks />,
  play: async ({ canvasElement }) => {
    const over = [{ backend: "anthropic:main", name: "Main Anthropic account", kind: "over", keysTotal: 220, limit: 200, withFailover: 200, over: 20 }];
    const send = spyOn(window, "fetch").mockImplementation(async () => new Response(JSON.stringify({ message: "This can't be done.", over }), { status: 409 }));
    const canvas = within(canvasElement);
    const screen = within(document.body);
    try {
      await userEvent.type(canvas.getByRole("textbox", { name: "Claude Code" }), "40");
      await userEvent.click(canvas.getByRole("button", { name: "Save limits" }));
      await expect(await screen.findByRole("alert")).toHaveTextContent("so that's $20.00 too much");
      await expect(screen.getByRole("link", { name: "See the backends and their limits" })).toHaveAttribute("href", "/admin/tokens/backends");
      await expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
      await expect(send).toHaveBeenCalledExactlyOnceWith("/api/admin/router-limits?check=1", expect.anything());
      send.mockImplementation(async () => new Response(JSON.stringify({ ok: true, warnings: [{ ...over[0], kind: "near" }] })));
      await userEvent.click(screen.getByRole("button", { name: "Back" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await userEvent.click(canvas.getByRole("button", { name: "Save limits" }));
      await expect(await screen.findByRole("alert")).toHaveTextContent("$220.00 of its $200.00 a month");
      await userEvent.type(screen.getByRole("textbox", { name: "Why?" }), "More for finals");
      await userEvent.click(screen.getByRole("button", { name: "Change" }));
      await waitFor(() => expect(send).toHaveBeenLastCalledWith("/api/admin/router-limits", expect.anything()));
    } finally {
      send.mockRestore();
    }
  },
};
