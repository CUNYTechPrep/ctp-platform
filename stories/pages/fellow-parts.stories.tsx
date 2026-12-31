import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { PartsView } from "../../app/fellows/[id]/parts-view";

const homework = { own: false, todo: [], items: [{ itemId: "a", week: 1, title: "The longest name on the list", kind: "CODE" as const, state: "turned-in" as const, at: new Date("2027-02-03T17:00:00Z"), href: "/homework/review/1", shared: null }] };
const helpUse = { own: false, limits: [], tokens: [], voice: [], code: null, models: null };

const meta = {
  title: "Pages/Fellow, some parts",
  component: PartsView,
  args: { name: "Maya Okafor", publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", label: "Homework and AI help", parts: { homework, helpUse }, now: new Date("2027-02-10T20:00:00Z") },
  parameters: { pathname: "/fellows/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11" },
} satisfies Meta<typeof PartsView>;

export default meta;
type Story = StoryObj<typeof meta>;

const parts = (canvasElement: HTMLElement) => within(canvasElement).getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent);

/** For staff who are also an instructor. */
export const BothParts: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Maya Okafor" })).toBeVisible();
    await expect(canvas.getByText(/^This page is private/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "See their profile" })).toHaveAttribute("href", "/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11");
    await expect(parts(canvasElement)).toEqual(["Homework", "AI help"]);
  },
};

export const ForTheirTA: Story = {
  args: { label: "Homework", parts: { homework, helpUse: null } },
  play: async ({ canvasElement }) => {
    await expect(parts(canvasElement)).toEqual(["Homework"]);
    await expect(within(canvasElement).getByRole("link", { name: "Who turned in what" })).toHaveAttribute("href", "/homework/review");
  },
};

export const ForStaff: Story = {
  args: { label: "AI help", parts: { homework: null, helpUse } },
  play: async ({ canvasElement }) => {
    await expect(parts(canvasElement)).toEqual(["AI help"]);
  },
};
