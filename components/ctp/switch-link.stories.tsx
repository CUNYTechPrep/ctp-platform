import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import { SwitchLink } from "@/components/ctp/switch-link";

const meta = { title: "CTP/SwitchLink", component: SwitchLink, args: { href: "#week-2", children: "Week 2" } } satisfies Meta<typeof SwitchLink>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Week 2 has less to show than Week 1, and the page keeps its height. */
export const LessToShow: Story = {
  render: function Weeks(args) {
    const [week, setWeek] = useState(1);
    return (
      <div id="main" className="grid content-start gap-4">
        {/* There's no other page to open here. */}
        <div onClick={(event) => event.preventDefault()}>
          <SwitchLink {...args} className="w-fit rounded-full border border-border px-3 py-1" onClick={() => setWeek(2)} />
        </div>
        <p className={week === 1 ? "h-96" : undefined}>What happened in Week {week}</p>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole("link", { name: "Week 2" });
    const main = canvasElement.querySelector<HTMLElement>("#main")!;
    const top = link.getBoundingClientRect().top;
    await userEvent.click(link);
    await expect(canvas.getByText("What happened in Week 2")).toBeVisible();
    await expect(Math.round(main.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(window.innerHeight - 1);
    await expect(link.getBoundingClientRect().top).toBe(top);
  },
};
