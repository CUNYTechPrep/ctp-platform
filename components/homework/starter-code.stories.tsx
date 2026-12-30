import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { StarterCode } from "@/components/homework/starter-code";

const meta = {
  title: "Homework/StarterCode",
  component: StarterCode,
  args: { itemId: "notes", slug: "tidy-notes", starterRepo: { bytes: 48_200 }, startsFrom: null },
  decorators: [(Story) => <div className="max-w-xl"><Story /></div>],
} satisfies Meta<typeof StarterCode>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The first part of an Interview Prep Task. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Download tidy-notes.zip" })).toHaveAttribute("href", "/api/homework/items/notes/starter");
    await expect(canvas.getByText("47 KB")).toBeVisible();
    await expect(canvas.getAllByRole("listitem")).toHaveLength(4);
    await expect(canvas.getByText(/git push -u origin --all/)).toBeVisible();
  },
};

/** A later part goes on with the same code. */
export const LaterPart: Story = {
  args: { slug: "two-notebooks", starterRepo: null, startsFrom: { week: 5, slug: "tidy-notes", title: "Notes that go missing", versionId: "notes-1" }, inSection: "?section=friday" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Notes that go missing" })).toHaveAttribute("href", "/homework/week/5/tidy-notes?section=friday");
    await expect(canvas.queryByRole("list")).toBeNull();
  },
};

/** In the preview of a draft, the first part can be a draft too. */
export const PreviewOfALaterPart: Story = {
  args: { ...LaterPart.args, versionId: "draft", inSection: "" },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Notes that go missing" })).toHaveAttribute("href", "/admin/homework/notes-1");
  },
};

/** The preview of a draft has that version's code. */
export const Preview: Story = {
  args: { versionId: "draft" },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Download tidy-notes.zip" })).toHaveAttribute("href", "/api/homework/items/notes/starter?version=draft");
  },
};
