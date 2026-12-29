import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { ScheduleTable } from "@/components/homework/schedule-table";
import type { Cell } from "@/lib/homework/schedule";
import { formatClassTime, toNewYorkClock } from "@/lib/homework/weeks";

const NOW = new Date("2027-02-10T17:00:00Z");
const FRIDAY = { id: "fri", name: "Friday 3:00 PM" };
const TUESDAY = { id: "tue", name: "Tuesday 6:30 PM" };
const FRI = { 2: new Date("2027-02-05T20:00:00Z"), 3: new Date("2027-02-12T20:00:00Z") };
const TUE = { 2: new Date("2027-02-02T23:30:00Z"), 3: new Date("2027-02-16T23:30:00Z") };
const cell = (sectionId: string, state: Cell["state"], at: Date | null, more: Partial<Cell> = {}): Cell => ({ sectionId, state, at, by: "class", usual: at && { at: at.toISOString(), text: formatClassTime(at) }, fixed: state === "out", clock: at && toNewYorkClock(at), ...more });

const request = fn<typeof fetch>();
const meta = {
  title: "Homework/ScheduleTable",
  component: ScheduleTable,
  args: {
    now: NOW,
    schedule: {
      title: "Spring, web dev",
      sections: [FRIDAY, TUESDAY],
      weeks: [
        {
          week: 2,
          cells: [cell("fri", "out", FRI[2]), cell("tue", "out", TUE[2], { fixed: false })],
          items: [
            { itemId: "coat", versionId: "coat-1", title: "Coat check", quiz: false, warnings: [], cells: [cell("fri", "out", FRI[2]), cell("tue", "out", new Date("2027-02-04T14:00:00Z"), { by: "item" })] },
            { itemId: "extra", versionId: "extra-1", title: "One more loop", quiz: false, warnings: ["Tuesday 6:30 PM: it was imported after its time, so it waits. Pick a time or publish it."], cells: [null, cell("tue", "late", TUE[2])] },
          ],
        },
        {
          week: 3,
          cells: [cell("fri", "date", FRI[3]), cell("tue", "date", new Date("2027-02-17T14:00:00Z"), { by: "week", usual: { at: TUE[3].toISOString(), text: formatClassTime(TUE[3]) } })],
          items: [
            { itemId: "hold", versionId: "hold-2", title: "Library hold", quiz: false, warnings: [], cells: [cell("fri", "date", FRI[3]), cell("tue", "held", null, { by: "item", usual: { at: TUE[3].toISOString(), text: formatClassTime(TUE[3]) } })] },
          ],
        },
        { week: 4, cells: [cell("fri", "none", null), cell("tue", "none", null)], items: [{ itemId: "vet", versionId: "vet-1", title: "The vet's office", quiz: false, warnings: ["Friday 3:00 PM: week 4 has no class date yet, so it doesn't go out."], cells: [cell("fri", "none", null), cell("tue", "none", null)] }] },
      ],
    },
  },
  beforeEach: () => {
    const real = globalThis.fetch;
    request.mockReset().mockResolvedValue(Response.json({ ok: true }));
    globalThis.fetch = request;
    return () => {
      globalThis.fetch = real;
    };
  },
} satisfies Meta<typeof ScheduleTable>;
export default meta;
type Story = StoryObj<typeof meta>;

const openWindow = async (canvasElement: HTMLElement, name: string) => {
  await userEvent.click(within(canvasElement).getByRole("button", { name }));
  return within(await within(document.body).findByRole("dialog"));
};
const pick = async (dialog: ReturnType<typeof within>, option: string) => {
  await userEvent.click(dialog.getByRole("combobox", { name: "Goes out" }));
  await userEvent.click(await within(document.body).findByRole("option", { name: option }));
  await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
};
const sent = () => JSON.parse(String(request.mock.calls.at(-1)![1]!.body)) as unknown;

/** Every section at its own time. What's out can't change, and what needs a look says so. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The week says when, once. Its homework has a time only when that's another one.
    await expect(canvas.getByRole("row", { name: /^Week 2/ })).toHaveTextContent("Fri, Feb 5, 3:00 PM");
    const out = canvas.getByRole("row", { name: /^Coat check/ });
    await expect(within(out).getAllByRole("cell")[0]).toHaveTextContent(/Out$/);
    await expect(within(out).getAllByRole("cell")[1]).toHaveTextContent("Out since Thu, Feb 4, 9:00 AM");
    await expect(canvas.getByRole("row", { name: /^Library hold/ })).toHaveTextContent("With its week");
    await expect(canvas.getByRole("row", { name: /^Library hold/ })).toHaveTextContent("Held back");
    await expect(canvas.getByRole("row", { name: /^One more loop/ })).toHaveTextContent("Not for this section");
    await expect(canvas.queryByRole("button", { name: "Change when Coat check goes out in Friday 3:00 PM" })).toBeNull();
  },
};

/** The sections are under each other, with their names. */
export const OnAPhone: Story = {
  globals: { viewport: { value: "mobile1" } },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole("row", { name: /^Library hold/ });
    await expect(within(row).getAllByRole("cell")).toHaveLength(2);
    await expect(within(row).getByText("Tuesday 6:30 PM")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};

/** A week in both sections at once, and an answer that says no first. */
export const AnotherTime: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const dialog = await openWindow(canvasElement, "Change when Week 3 goes out in Friday 3:00 PM");
    await expect(dialog.getByText("Friday, February 12 at 3:00 PM. When the class moves, this moves too.")).toBeInTheDocument();
    await pick(dialog, "At another time");
    const box = dialog.getByLabelText("Date and time");
    await expect(box).toHaveValue("2027-02-12T15:00");
    await userEvent.clear(box);
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent("Pick a date and a time.");
    await expect(request).not.toHaveBeenCalled();
    await userEvent.type(box, "2027-02-11T09:00");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Tuesday 6:30 PM" }));
    request.mockResolvedValueOnce(Response.json({ error: "validation", message: "That time has passed. Pick a later one, or publish it now." }, { status: 422 }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(dialog.getByRole("alert")).toHaveTextContent("That time has passed."));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(sent()).toEqual({ week: 3, sectionIds: ["fri", "tue"], when: { clock: "2027-02-11T09:00" } });
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

export const HoldingAndGoingBack: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const hold = await openWindow(canvasElement, "Change when Library hold goes out in Friday 3:00 PM");
    await pick(hold, "Not yet, hold it back");
    await userEvent.click(hold.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(sent()).toEqual({ itemId: "hold", sectionIds: ["fri"], when: "hold" });
    const back = await openWindow(canvasElement, "Change when Library hold goes out in Tuesday 6:30 PM");
    await expect(back.getByRole("combobox", { name: "Goes out" })).toHaveTextContent("Not yet, hold it back");
    await pick(back, "With the rest of its week");
    await userEvent.click(back.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(sent()).toEqual({ itemId: "hold", sectionIds: ["tue"], when: "usual" });
  },
};

/** The class was already, so there's no going back to its time. */
export const PastItsTime: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const dialog = await openWindow(canvasElement, "Change when One more loop goes out in Tuesday 6:30 PM");
    await expect(dialog.getByRole("combobox", { name: "Goes out" })).toHaveTextContent("At another time");
    await userEvent.click(dialog.getByRole("combobox", { name: "Goes out" }));
    await expect(await within(document.body).findByRole("option", { name: "With the rest of its week" })).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
  },
};
