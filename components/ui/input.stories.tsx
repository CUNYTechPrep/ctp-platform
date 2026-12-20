import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const meta = {
  title: "UI/Input",
  component: Input,
  args: { placeholder: "name@example.org" },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => (
    <div className="grid max-w-sm gap-2">
      <Label htmlFor="email">Email address</Label>
      <Input id="email" type="email" {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByLabelText("Email address");
    await userEvent.type(input, "ada@example.org");
    await expect(input).toHaveValue("ada@example.org");
  },
};

export const Disabled: Story = {
  render: (args) => (
    <div className="grid max-w-sm gap-2">
      <Label htmlFor="disabled-input">Email address</Label>
      <Input id="disabled-input" disabled {...args} />
    </div>
  ),
};

export const Invalid: Story = {
  render: (args) => (
    <div className="grid max-w-sm gap-2">
      <Label htmlFor="invalid-input">Email address</Label>
      <Input id="invalid-input" aria-invalid="true" aria-describedby="invalid-hint" defaultValue="ada@example" {...args} />
      <p id="invalid-hint" className="text-sm text-destructive">
        Enter an email address, for example name@example.org.
      </p>
    </div>
  ),
};
