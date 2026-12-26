import type { Meta, StoryObj } from "@storybook/react-vite";
import { useId, useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { TagInput } from "@/components/ctp/tag-input";

const meta = {
  title: "CTP/TagInput",
  component: TagInput,
  args: { value: [], onChange: fn() },
} satisfies Meta<typeof TagInput>;

export default meta;
type Story = StoryObj<typeof meta>;

// Controlled by a small wrapper, the way the profile form controls it.
function Controlled({ initial = [], maxTags }: { initial?: string[]; maxTags?: number }) {
  const [value, setValue] = useState(initial);
  const id = useId();
  return (
    <div className="max-w-md">
      <TagInput
        id={id}
        value={value}
        onChange={setValue}
        placeholder="Type a skill and press Enter"
        maxTags={maxTags}
        maxLength={30}
      />
    </div>
  );
}

export const Empty: Story = {
  render: () => <Controlled />,
};

// Enter adds a skill, a duplicate (any case) is ignored, and Backspace on an empty field removes the last one.
export const AddAndRemove: Story = {
  render: () => <Controlled initial={["TypeScript"]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByPlaceholderText("Type a skill and press Enter");
    await userEvent.type(input, "React{Enter}");
    await expect(canvas.getByText("React")).toBeVisible();
    await userEvent.type(input, "typescript{Enter}");
    await expect(canvas.getAllByText(/typescript/i)).toHaveLength(1);
    await userEvent.type(input, "{Backspace}");
    await expect(canvas.queryByText("React")).toBeNull();
  },
};

export const AtLimit: Story = {
  render: () => <Controlled initial={["SQL", "Git"]} maxTags={2} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByPlaceholderText("Up to 2 skills")).toBeDisabled();
  },
};
