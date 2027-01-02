import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test";

import { FullScreenControls, FullScreenLink } from "@/components/ctp/full-screen";

const fill = fn();
const leave = fn();
let on = false;
/** A browser can't fill the screen in a test, so this stands in for it. */
function browser({ has = true, refuses = false } = {}) {
  const change = (to: boolean) => {
    on = to;
    document.dispatchEvent(new Event("fullscreenchange"));
  };
  on = false;
  fill.mockReset().mockImplementation(async () => {
    if (refuses) throw new TypeError("Permissions check failed");
    change(true);
  });
  leave.mockReset().mockImplementation(async () => change(false));
  const own = [
    [document, "fullscreenElement", { get: () => (on ? document.documentElement : null) }],
    [document, "fullscreenEnabled", { get: () => has }],
    [document, "exitFullscreen", { value: leave }],
    [document.documentElement, "requestFullscreen", { value: has ? fill : undefined }],
  ] as const;
  for (const [target, name, how] of own) Object.defineProperty(target, name, { configurable: true, ...how });
  return () => {
    for (const [target, name] of own) Reflect.deleteProperty(target, name);
  };
}

const meta = {
  title: "CTP/FullScreen",
  component: FullScreenControls,
  args: { closeHref: "#close" },
  beforeEach: () => browser(),
  decorators: [(Story) => <div onClick={(event) => event.preventDefault()} role="presentation"><Story /></div>],
} satisfies Meta<typeof FullScreenControls>;
export default meta;
type Story = StoryObj<typeof meta>;

/** On the page that leads there. */
export const Opens: Story = {
  render: () => <FullScreenLink href="#large" />,
  play: async ({ canvas }) => {
    const link = canvas.getByRole("link", { name: "Show full screen" });
    await expect(link).toHaveAttribute("href", "#large");
    await userEvent.click(link);
    await expect(fill).toHaveBeenCalledTimes(1);
    // In a new tab, this page stays as it is.
    fireEvent.click(link, { ctrlKey: true });
    await expect(fill).toHaveBeenCalledTimes(1);
  },
};

/** On the page with large text, after Esc or when someone opened its address. */
export const OnTheLargePage: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Close" })).toHaveAttribute("href", "#close");
    canvas.getByRole("button", { name: "Show full screen" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(canvas.queryByRole("button")).toBeNull());
    await expect(canvas.getByRole("link", { name: "Close" })).toHaveFocus();
    // Esc is the browser's own, and the page stays.
    await document.exitFullscreen();
    await expect(await canvas.findByRole("button", { name: "Show full screen" })).toBeVisible();
  },
};

/** Another week keeps the full screen, and a page without these ends it. */
export const LeadsOn: Story = {
  tags: ["!design-system"],
  render: function Render() {
    const [page, open] = useState(1);
    return (
      <>
        <button type="button" onClick={() => open(page + 1)}>Next page</button>
        {page < 3 && <FullScreenControls key={page} closeHref="#close" />}
      </>
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show full screen" }));
    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));
    await new Promise((done) => setTimeout(done, 20));
    await expect(leave).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
  },
};

/** The link opens its page all the same. */
export const Refused: Story = {
  tags: ["!design-system"],
  beforeEach: () => browser({ refuses: true }),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show full screen" }));
    await expect(fill).toHaveBeenCalledTimes(1);
    await expect(canvas.getByRole("button", { name: "Show full screen" })).toBeVisible();
  },
};

/** Like an iPhone. */
export const WithoutFullScreen: Story = {
  beforeEach: () => browser({ has: false }),
  render: (args) => <><FullScreenLink href="#large" /><FullScreenControls {...args} /></>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button")).toBeNull();
    await userEvent.click(canvas.getByRole("link", { name: "Show full screen" }));
    await expect(canvas.getByRole("link", { name: "Close" })).toBeVisible();
  },
};
