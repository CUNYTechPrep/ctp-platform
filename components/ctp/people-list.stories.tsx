import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { PeopleList } from "@/components/ctp/people-list";

// A 1x1 inline image, so the story does not depend on the network.
const PIXEL = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><rect width='48' height='48' fill='%23336699'/></svg>";

const meta = {
  title: "CTP/PeopleList",
  component: PeopleList,
  args: { label: "On the team", people: [{ name: "Ana Lima", profile: "/people/ana", image: PIXEL }, { name: "Maya Okafor", profile: "/people/maya", image: null }, { name: "Ben Cole", profile: null, image: null }] },
} satisfies Meta<typeof PeopleList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Ben's profile isn't open to whoever looks, so there are only a name and initials. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const list = within(within(canvasElement).getByRole("list", { name: "On the team" }));
    await expect(list.getAllByRole("listitem")).toHaveLength(3);
    await expect(list.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Ana Lima", "/people/ana"], ["Maya Okafor", "/people/maya"]]);
    await expect(list.getByText("Ben Cole")).toBeVisible();
  },
};

export const LongName: Story = {
  args: { people: [{ name: "Maximiliana Konstantinopolitanskaya-Featherstonehaugh de la Fuente", profile: "/people/max", image: null }] },
  decorators: [(Story) => <div className="w-56"><Story /></div>],
};
