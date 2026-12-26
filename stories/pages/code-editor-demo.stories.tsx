import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { CodeEditorDemo } from "../../app/design-system/code-editor-demo";

const meta = {
  title: "Pages/Code editor demo",
  component: CodeEditorDemo,
} satisfies Meta<typeof CodeEditorDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each language keeps what was typed in it. */
export const SwitchesLanguage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = await canvas.findByRole("textbox", { name: "Your code" });
    await waitFor(() => expect(box).toHaveTextContent("function longestName"));
    await userEvent.click(box);
    await userEvent.keyboard("// mine ");
    await expect(box).toHaveTextContent("// mine");

    await userEvent.click(canvas.getByRole("button", { name: "Python" }));
    await expect(canvas.getByRole("button", { name: "Python" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(box).toHaveTextContent("def longest_name"));
    await expect(box).not.toHaveTextContent("// mine");

    await userEvent.click(canvas.getByRole("button", { name: "TypeScript" }));
    await waitFor(() => expect(box).toHaveTextContent("// mine"));
  },
};
