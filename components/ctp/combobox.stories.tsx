import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import { Combobox } from "./combobox";

const options = [{ value: "No one this week", last: true }, { value: "Priya Shah", hint: "Friday" }, { value: "Samira Rivera", hint: "Tuesday" }, { value: "Theo Park", hint: "Tuesday" }];

const meta = {
  title: "CTP/Combobox",
  component: Combobox,
  args: { label: "Who helped you", value: "", options, placeholder: "Pick or type a name", noMatch: "No fellow has that name. You can still use it.", onChange: () => {} },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <div className="min-h-64 max-w-xs">
        <Combobox {...args} value={value} onChange={setValue} />
      </div>
    );
  },
} satisfies Meta<typeof Combobox>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Opens on a click with everything in it, and picks with the mouse. */
export const Picks: Story = {
  parameters: { about: "Click the box and pick someone, or type a part of a name, like sa ri. A name that isn't in the list stays too." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("combobox", { name: "Who helped you" });
    await userEvent.click(box);
    await userEvent.click(canvas.getByRole("option", { name: /Theo Park/ }));
    await expect(box).toHaveValue("Theo Park");
    await expect(box).toHaveFocus();
    await userEvent.click(box);
    await expect(canvas.getAllByRole("option")).toHaveLength(4);
    await expect(canvas.getByRole("option", { selected: true })).toHaveTextContent("Theo Park");
  },
};

/** Finds by the start of any word, with the keyboard alone. */
export const Types: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("combobox", { name: "Who helped you" });
    await userEvent.type(box, "riv");
    await expect(canvas.getAllByRole("option")).toHaveLength(1);
    await userEvent.keyboard("{Escape}");
    await expect(canvas.queryByRole("listbox")).toBeNull();
    await expect(box).toHaveValue("riv");
    await userEvent.keyboard("{ArrowDown}{ArrowUp}{Enter}");
    await expect(box).toHaveValue("Theo Park");
  },
};

/** The answer that isn't a name is found from its first letter on, after the names. */
export const NotAName: Story = {
  tags: ["!design-system"],
  args: { options: [...options, { value: "Noor Aziz", hint: "Friday" }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("combobox");
    const shown = () => canvas.getAllByRole("option").map(({ textContent }) => textContent);
    await userEvent.type(box, "th");
    await expect(shown()).toEqual(["Theo ParkTuesday"]);
    await userEvent.clear(box);
    await userEvent.type(box, "no");
    await expect(shown()).toEqual(["Noor AzizFriday", "No one this week"]);
    await userEvent.type(box, " one");
    await expect(shown()).toEqual(["No one this week"]);
  },
};

/** Keeps a name that isn't in the list. */
export const KeepsAnotherName: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("combobox"), "Nora");
    await expect(canvas.getByRole("status")).toHaveTextContent("You can still use it");
    await expect(canvas.getByRole("combobox")).toHaveValue("Nora");
  },
};

export const ReadOnly: Story = { args: { value: "Priya Shah", readOnly: true } };
