import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { ThemeToggle } from "@/components/ctp/theme-toggle";

const meta = {
  title: "CTP/ThemeToggle",
  component: ThemeToggle,
} satisfies Meta<typeof ThemeToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

// The story starts from whatever theme its project pins (light or dark), so the
// same test runs in both. Each click must flip the .dark class and the label.
export const SwitchesTheme: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const html = document.documentElement;

    // The toggle is disabled until the client has mounted.
    const toggle = await canvas.findByRole("button", { name: /switch to (light|dark) theme/i });
    await waitFor(() => expect(toggle).toBeEnabled());

    const startedDark = html.classList.contains("dark");
    await userEvent.click(toggle);
    await waitFor(() => expect(html.classList.contains("dark")).toBe(!startedDark));
    await expect(
      canvas.getByRole("button", { name: startedDark ? "Switch to dark theme" : "Switch to light theme" }),
    ).toBeVisible();

    // After the first click the label is the one the check above looked for.
    await userEvent.click(canvas.getByRole("button", { name: startedDark ? "Switch to dark theme" : "Switch to light theme" }));
    await waitFor(() => expect(html.classList.contains("dark")).toBe(startedDark));
  },
};
