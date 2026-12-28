import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, within } from "storybook/test";

import { CloudflareLink } from "@/components/ctp/cloudflare-link";
import { CLOUDFLARE_LOGS, searchFor } from "@/lib/platform/cloudflare-logs";

const meta = {
  title: "CTP/CloudflareLink",
  component: CloudflareLink,
  args: { name: "router.chat.no_answer", search: searchFor("ctp-platform-staging", { problem: "router.chat.no_answer" }) },
  // The tests click it, and nothing should open.
  decorators: [(Story) => <div onClick={(event) => event.preventDefault()} role="presentation"><Story /></div>],
} satisfies Meta<typeof CloudflareLink>;
export default meta;
type Story = StoryObj<typeof meta>;

/** It opens the logs in a new tab and copies the search. */
export const Default: Story = {};

export const Copies: Story = {
  tags: ["!design-system"],
  beforeEach: () => void spyOn(navigator.clipboard, "writeText").mockResolvedValue(),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole("link", { name: "router.chat.no_answer in Cloudflare's logs, in a new tab" });
    await expect(link).toHaveAttribute("href", CLOUDFLARE_LOGS);
    await expect(link).toHaveAttribute("target", "_blank");
    await userEvent.click(link);
    await expect(await canvas.findByText(/^Search copied/)).toBeVisible();
    await expect(navigator.clipboard.writeText).toHaveBeenCalledWith(args.search);
  },
};

export const CannotCopy: Story = {
  tags: ["!design-system"],
  beforeEach: () => {
    spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("no"));
    spyOn(document, "execCommand").mockReturnValue(false);
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("link"));
    await expect(await canvas.findByText(args.search)).toBeVisible();
  },
};
