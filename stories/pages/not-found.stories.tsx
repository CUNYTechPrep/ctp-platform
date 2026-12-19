import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import NotFound from "../../app/not-found";

const meta = {
  title: "Pages/Not found (404)",
  component: NotFound,
} satisfies Meta<typeof NotFound>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Page not found" })).toBeVisible();
  },
};
