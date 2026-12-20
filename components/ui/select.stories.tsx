import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const meta = {
  title: "UI/Select",
  component: Select,
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

const ROLE_OPTIONS = ["Fellow", "Mentor", "Alumni", "Staff"];

export const Default: Story = {
  render: () => (
    <Select defaultValue="Fellow">
      <SelectTrigger className="w-56" aria-label="Role">
        <SelectValue placeholder="Choose a role" />
      </SelectTrigger>
      <SelectContent>
        {ROLE_OPTIONS.map((option) => (
          <SelectItem key={option} value={option}>
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    const trigger = canvas.getByRole("combobox", { name: "Role" });
    await expect(trigger).toHaveTextContent("Fellow");
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole("option", { name: "Mentor" }));
    await expect(trigger).toHaveTextContent("Mentor");
    // Wait for the list to close, so the page is no longer hidden behind it when the accessibility check runs.
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  },
};

export const Disabled: Story = {
  render: () => (
    <Select disabled defaultValue="Staff">
      <SelectTrigger className="w-56" aria-label="Role">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="Staff">Staff</SelectItem>
      </SelectContent>
    </Select>
  ),
};
