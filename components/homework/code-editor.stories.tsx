import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { CodeEditor, type CodeEditorProps } from "@/components/homework/code-editor";
import { SAMPLE_STARTER } from "@/lib/runner/sample";

/** The page around it keeps the language. */
function WithLanguage({ language: first, ...rest }: CodeEditorProps) {
  const [language, setLanguage] = useState(first);
  return <CodeEditor {...rest} language={language} onLanguageChange={setLanguage} />;
}

const meta = {
  title: "Homework/CodeEditor",
  component: CodeEditor,
  args: { initialDrafts: SAMPLE_STARTER, language: "typescript" },
  render: (args) => <WithLanguage {...args} />,
} satisfies Meta<typeof CodeEditor>;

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

export const ReadOnly: Story = {
  args: { readOnly: true, language: "python" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("textbox", { name: "Your code" })).toHaveAttribute("aria-readonly", "true");
    await expect(canvas.getByText(/can be read and run, but not changed/)).toBeVisible();
  },
};
