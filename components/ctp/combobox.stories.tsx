import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { closeListFirst } from "@/app/admin/tokens/owner-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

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

const many = Array.from({ length: 40 }, (_, at) => ({ value: `Fellow ${at + 1}`, hint: "Web development" }));
/** Every part of the open list that should be there can be seen, with nothing over it. */
const seesAll = (list: HTMLElement) => {
  const { left, right, top, bottom } = list.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight || left < 0 || right > document.documentElement.clientWidth || bottom - top < 80) return false;
  return [top + 6, (top + bottom) / 2, bottom - 6].every((y) => list.contains(document.elementFromPoint((left + right) / 2, y)));
};

/** In a window with a scrollbar, which would cut off a list inside it. */
export const InAWindow: Story = {
  parameters: { about: "In a window, the list is on top of it, so the window can't cut it off. Escape closes the list first." },
  args: { options: many, label: "Key" },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <div className="min-h-96">
        <Dialog>
          <DialogTrigger asChild><Button>Add key</Button></DialogTrigger>
          <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto" onEscapeKeyDown={closeListFirst}>
            <DialogHeader>
              <DialogTitle>Add a key</DialogTitle>
              <DialogDescription>It uses this account from then on.</DialogDescription>
            </DialogHeader>
            <Combobox {...args} value={value} onChange={setValue} />
          </DialogContent>
        </Dialog>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(screen.getByRole("button", { name: "Add key" }));
    const box = await screen.findByRole("combobox", { name: "Key" });
    await userEvent.click(box);
    const over = screen.getByRole("listbox", { name: "Key" });
    await waitFor(() => expect(seesAll(over)).toBe(true));
    // The last one, with the keyboard, scrolls into view.
    await userEvent.keyboard("{ArrowUp}");
    const last = screen.getByRole("option", { name: /Fellow 40/ });
    await waitFor(() => expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(over.getBoundingClientRect().bottom + 1));
    await userEvent.keyboard("{Escape}");
    await expect(screen.queryByRole("listbox")).toBeNull();
    // It can still be fading in.
    await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible());
    await userEvent.click(box);
    await userEvent.click(screen.getByRole("option", { name: /Fellow 3 / }));
    await expect(box).toHaveValue("Fellow 3");
    await expect(screen.getByRole("dialog")).toBeVisible();
    await userEvent.click(box);
  },
};

/** Near the bottom of the screen it opens upward, and it follows its field when the page scrolls. */
export const NearTheBottom: Story = {
  tags: ["!design-system"],
  args: { options: many },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <div className="h-[150dvh] pt-[calc(100dvh-6rem)]">
        <div className="max-w-xs"><Combobox {...args} value={value} onChange={setValue} /></div>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    window.scrollTo(0, 0);
    const canvas = within(canvasElement);
    const box = canvas.getByRole("combobox");
    await userEvent.click(box);
    const over = canvas.getByRole("listbox");
    await waitFor(() => expect(over.getBoundingClientRect().bottom).toBeLessThanOrEqual(box.getBoundingClientRect().top));
    await expect(seesAll(over)).toBe(true);
    window.scrollTo(0, 200);
    await waitFor(() => expect(seesAll(over)).toBe(true));
    await waitFor(() => expect(Math.min(Math.abs(over.getBoundingClientRect().bottom - box.getBoundingClientRect().top), Math.abs(over.getBoundingClientRect().top - box.getBoundingClientRect().bottom))).toBeLessThan(6));
    window.scrollTo(0, 0);
  },
};

export const ReadOnly: Story = { args: { value: "Priya Shah", readOnly: true } };
