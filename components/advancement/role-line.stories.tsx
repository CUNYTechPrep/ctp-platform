import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { roleStops } from "@/lib/badges/badges";

import { RoleLine } from "./role-line";

const meta = {
  title: "Advancement/RoleLine",
  component: RoleLine,
  parameters: { layout: "padded" },
  args: { stops: roleStops([{ kind: "TPM", label: "TPM", picture: "/badges/tpm.webp", shown: true }], [{ role: "TPM", is: "met" }, { role: "DEVOPS", is: "met" }, { role: "SECURITY", is: "not met" }]) },
} satisfies Meta<typeof RoleLine>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A stop is filled in once someone gave the badge. None of them is where they are now. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const stops = within(within(canvasElement).getByRole("list", { name: "Role badges" })).getAllByRole("listitem");
    await expect(stops.map((stop) => [...stop.querySelectorAll("p")].map(({ textContent }) => textContent))).toEqual([["TPM", "You have it"], ["DevOps", "Requirements met", "Your instructors or CTP staff give it"], ["Security", "Not yet"], ["Platform", "Not yet"]]);
    await expect(stops.some((stop) => stop.hasAttribute("aria-current"))).toBe(false);
  },
};

export const OnAPhone: Story = { globals: { viewport: { value: "mobile1" } } };
