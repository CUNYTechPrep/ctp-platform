import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ProjectView } from "@/app/projects/[id]/project-view";

const meta = {
  title: "Pages/Project",
  component: ProjectView,
  args: {
    name: "Night Owls",
    project: "A map of quiet places to study at night",
    projectUrl: "https://owls.example.com",
    repoUrl: "https://github.com/example-owls/study-map",
    people: [{ name: "Ana Lima", profile: "/people/ana", image: null }, { name: "Ben Cole", profile: "/people/ben", image: null }],
  },
} satisfies Meta<typeof ProjectView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Night Owls" })).toBeVisible();
    await expect(canvas.getByText("A map of quiet places to study at night")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Open the project of Night Owls, in a new tab" })).toHaveAttribute("href", "https://owls.example.com");
    await expect(canvas.getByRole("link", { name: "See the code on GitHub of Night Owls, in a new tab" })).toHaveAttribute("href", "https://github.com/example-owls/study-map");
    await expect(within(canvas.getByRole("list", { name: "People" })).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/people/ana", "/people/ben"]);
  },
};

/** Nobody has a public profile. The page doesn't say so, and has nothing where the list would be. */
export const NobodyToShow: Story = {
  args: { people: [], projectUrl: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("heading", { level: 2 })).toBeNull();
    await expect(canvas.queryByText(/people|private|nobody|hidden|shown/i)).toBeNull();
  },
};
