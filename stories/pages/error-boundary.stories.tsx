import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import ErrorBoundary from "../../app/error";

const meta = {
  title: "Pages/Error boundary (500)",
  component: ErrorBoundary,
  args: { error: new Error("The directory could not be loaded"), reset: fn() },
} satisfies Meta<typeof ErrorBoundary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.reset).toHaveBeenCalledTimes(1);
  },
};
