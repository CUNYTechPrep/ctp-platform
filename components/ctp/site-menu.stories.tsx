import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { SideMenuOfSite } from "@/components/ctp/site-menu";

const meta = { title: "CTP/SiteMenu", component: SideMenuOfSite, parameters: { layout: "padded", pathname: "/homework/week/3/coat-check" } } satisfies Meta<typeof SideMenuOfSite>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A page inside Homework, so that's the one that's marked. */
export const Fellow: Story = {
  args: {
    menu: {
      main: [{ url: "/me", title: "Dashboard" }, { url: "/homework", title: "Homework" }, { url: "/me/sprint", title: "Sprint" }, { url: "/me/team", title: "Your team" }, { url: "/me/advancement", title: "Advancement" }, { url: "/syllabus", title: "Syllabus" }, { url: "/class-docs/homework-guide", title: "Class docs", also: ["/class-docs"] }],
      more: [{ url: "/me/teams", title: "Sprint recap" }, { url: "/me/ai", title: "Your AI", also: ["/me/keys"] }, { url: "/directory", title: "Directory" }, { url: "/platform", title: "Platform" }],
    },
  },
  render: (args) => <div className="w-44"><SideMenuOfSite {...args} /></div>,
  play: async ({ canvasElement }) => {
    const menu = within(within(canvasElement).getByRole("navigation", { name: "Main" }));
    await expect(menu.getAllByRole("list")).toHaveLength(2);
    await expect(menu.getAllByRole("link").filter((link) => link.hasAttribute("aria-current")).map(({ textContent }) => textContent)).toEqual(["Homework"]);
  },
};
