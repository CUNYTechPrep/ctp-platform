import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { BarPick } from "@/components/ctp/bar-pick";
import { PageHeader } from "@/components/ctp/page-header";

const meta = {
  title: "CTP/BarPick",
  component: BarPick,
  args: {
    label: "Sprint",
    current: "/teams/night-owls/people",
    options: [
      { text: "Sprint 1", detail: "Feb 19 to Mar 5", end: "Finished", href: "/teams/night-owls/people?sprint=1" },
      { text: "Sprint 2", detail: "Mar 5 to Mar 19", end: "Now", href: "/teams/night-owls/people" },
    ],
  },
  render: (args) => <PageHeader title="Night Owls" facts={<><BarPick {...args} /><span>Now, until Fri, Mar 19</span></>} />,
} satisfies Meta<typeof BarPick>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The sprint that's on now, and the ones that are finished. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: "Sprint: Sprint 2" });
    button.focus();
    await userEvent.keyboard("{Enter}");
    const menu = within(await within(document.body).findByRole("menu"));
    await waitFor(() => expect(menu.getByRole("menuitem", { name: /Sprint 1/ })).toBeVisible());
    await expect(menu.getByRole("menuitem", { name: /Sprint 1/ })).toHaveAttribute("href", "/teams/night-owls/people?sprint=1");
    await expect(menu.getByRole("menuitem", { current: "page" })).toHaveTextContent("Sprint 2");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(button).toHaveFocus());
  },
};

/** In the first sprint there's nothing else to pick. */
export const OnlyOne: Story = {
  args: { options: [{ text: "Sprint 1", href: "/teams/night-owls/people" }] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
    await expect(within(canvasElement).getByText("Sprint 1")).toBeVisible();
  },
};
