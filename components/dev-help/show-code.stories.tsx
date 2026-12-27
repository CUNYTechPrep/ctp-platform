import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, within } from "storybook/test";

import { ShowCode } from "@/components/dev-help/show-code";

const code = `import { Button } from "@/components/ui/button";\n\n<Button variant="outline">Save profile</Button>`;
const meta = { title: "Docs/ShowCode", component: ShowCode, args: { name: "Outline", code } } satisfies Meta<typeof ShowCode>;
export default meta;
type Story = StoryObj<typeof meta>;

/** With the keyboard alone: open it, copy it, and close it again. */
export const Copies: Story = {
  play: async ({ canvasElement }) => {
    const copied = spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("region")).toBeNull();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("button", { name: "Hide code of Outline" })).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByRole("region", { name: "Code of Outline" }).textContent).toBe(code);
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    await expect(copied).toHaveBeenCalledWith(code);
    await expect(await canvas.findByText("Copied")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Copy code of Outline" })).toHaveFocus();
  },
};

/** The browser said no in both ways, so it says what to do. */
export const CannotCopy: Story = {
  play: async ({ canvasElement }) => {
    spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("no"));
    spyOn(document, "execCommand").mockReturnValue(false);
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Show code of Outline" }));
    await userEvent.click(canvas.getByRole("button", { name: "Copy code of Outline" }));
    await expect(await canvas.findByText(/Select the code instead/)).toBeVisible();
  },
};
