import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { CodeUseView } from "@/app/admin/tokens/code-use-view";
import type { CodeUse } from "@/lib/ai/code-use";
import type { KeyHolder } from "@/lib/ai/router-keys";

const meta = { title: "Pages/CodeUse", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const now = new Date("2027-03-16T12:00:00Z");
const key = (id: string, used: number) => ({ id, name: `code-${id}`, used, limit: 5 });
const use: CodeUse = { state: "ok", keys: [{ ...key("1", 1.35), expires: "2027-05-16T04:00:00.000Z" }, { ...key("2", 3), expires: "2027-03-01T05:00:00.000Z" }, key("3", 5), key("4", 4.2), key("5", 0)], models: [{ id: "6", name: "models-6", state: "paused" }, { id: "7", name: "models-7" }] };
const person = (id: string, name: string, as: KeyHolder["as"], keys: string[]): KeyHolder => ({ id, name, handle: `example-${id}`, as, keys });
const people = [person("ana", "Ana Ruiz", "Fellow", ["1", "6"]), person("ben", "Ben Cole", "TA", ["2"]), person("cy", "Cy Park", null, ["3"]), person("di", "Di Moss", "Staff", [])];
const optionsIn = (screen: { getAllByRole: (role: "option") => HTMLElement[] }) => screen.getAllByRole("option").map(({ textContent }) => textContent);

/** Every key, the ones nearest to their budget first. */
export const Staff: Story = {
  render: () => <CodeUseView use={use} people={people} now={now} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByRole("rowheader").map(({ textContent }) => textContent);
    await expect(rows[0]).toMatch(/Cy Park.*Used up/);
    await expect(rows[1]).toMatch(/Not linked to anyone.*Close to running out/);
    await expect(rows[2]).toMatch(/Ana Ruiz.*Key code-1/);
    // The last day has its own column, also for a key without one.
    await expect(canvas.getAllByRole("row").slice(1, 6).map((row) => within(row).getAllByRole("cell")[0].textContent)).toEqual(["No last day", "No last day", "May 15, 2027", "No last day", "Feb 28, 2027"]);
    // Stopped keys come last, and nothing warns about their budget.
    await expect(rows[4]).toMatch(/^Ben ColeKey code-2 stopped working$/);
    const models = within(canvas.getByRole("region", { name: "Keys for the models" }));
    await expect(models.getAllByRole("rowheader").map(({ textContent }) => textContent)).toEqual(["Not linked to anyone", "Ana Ruiz"]);
    await expect(models.getByRole("cell", { name: "models-6 is paused" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /^Stop key/ })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Choose who uses key code-4" }));
    const screen = within(document.body);
    await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(screen.getByRole("combobox", { name: "Person" }));
    // Someone who can't have a key anymore isn't there.
    await expect(optionsIn(screen)).toEqual(["Nobody", "Ana Ruiz, example-anaFellow, has 2 keys", "Ben Cole, example-benTA, has a key", "Di Moss, example-diStaff"]);
    await userEvent.clear(screen.getByRole("combobox", { name: "Person" }));
    await userEvent.type(screen.getByRole("combobox", { name: "Person" }), "example-d");
    await expect(optionsIn(screen)).toEqual(["Di Moss, example-diStaff"]);
    await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    // Escape closes the list, and the dialog only after that.
    await userEvent.keyboard("{Escape}");
    await expect(screen.queryByRole("listbox")).toBeNull();
    await expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.clear(screen.getByRole("combobox", { name: "Person" }));
    await userEvent.type(screen.getByRole("combobox", { name: "Person" }), "mos{Enter}");
    await expect(screen.getByRole("combobox", { name: "Person" })).toHaveValue("Di Moss, example-di");
    await expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

export const StaffNotSetUp: Story = { render: () => <CodeUseView use={{ state: "off" }} people={people} now={now} /> };
export const StaffNoAnswer: Story = { render: () => <CodeUseView use={{ state: "unavailable" }} people={people} now={now} /> };

const answer = (body: unknown, status: number) => async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
async function createFor(canvasElement: HTMLElement, kind?: string, noLastDay = false) {
  await userEvent.click(within(canvasElement).getByRole("button", { name: "Create key" }));
  const screen = within(document.body);
  const dialog = await screen.findByRole("dialog");
  await expect(within(dialog).getByRole("button", { name: "Create key" })).toBeDisabled();
  await userEvent.type(within(dialog).getByRole("combobox", { name: "Person" }), "zed");
  await expect(within(dialog).getByRole("status")).toHaveTextContent("Keys are for fellows, TAs, instructors and staff.");
  await expect(within(dialog).getByRole("button", { name: "Create key" })).toBeDisabled();
  await userEvent.clear(within(dialog).getByRole("combobox", { name: "Person" }));
  await userEvent.type(within(dialog).getByRole("combobox", { name: "Person" }), "di m");
  await userEvent.click(screen.getByRole("option", { name: /Di Moss/ }));
  await expect(screen.queryByRole("listbox")).toBeNull();
  const lastDay = within(dialog).getByLabelText("Last day");
  await expect(lastDay).toHaveValue("2027-05-15");
  await expect(lastDay).toHaveAccessibleDescription(/stops at the end of this day/);
  if (noLastDay) {
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "No last day" }));
    await expect(lastDay).toBeDisabled();
    await expect(lastDay).toHaveAccessibleDescription(/works until staff stop it/);
  }
  if (kind) {
    await userEvent.click(within(dialog).getByRole("combobox", { name: "What it's for" }));
    await userEvent.click(await screen.findByRole("option", { name: kind }));
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  }
  await userEvent.click(within(dialog).getByRole("button", { name: "Create key" }));
  return screen;
}

/** It works on every key, also one that an app may be using. A key that's off for good has no button. */
export const StaffStopsKey: Story = {
  render: () => <CodeUseView use={{ ...use, keys: [key("4", 1), { ...key("2", 3), state: "off" }] }} people={people} now={now} canStop />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(fn(answer({ ok: true }, 200)));
    const canvas = within(canvasElement);
    const screen = within(document.body);
    const sent = (id: string, state: string) => expect(send).toHaveBeenLastCalledWith("/api/admin/router-keys/state", expect.objectContaining({ body: JSON.stringify({ routerId: id, state }) }));
    const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    try {
      await expect(canvas.getByRole("rowheader", { name: /Key code-2 is turned off/ })).toBeVisible();
      await expect(canvas.queryByRole("button", { name: /key code-2$/ })).toHaveTextContent("Change");
      await userEvent.click(canvas.getByRole("button", { name: "Stop key code-4" }));
      await expect(await screen.findByRole("dialog")).toHaveTextContent("It isn't linked to anyone, so an app may be using it.");
      await expect(send).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Pause" }));
      await sent("4", "paused");
      await closed();
      await userEvent.click(canvas.getByRole("button", { name: "Stop key code-4" }));
      await userEvent.click(await screen.findByRole("button", { name: "Turn off for good" }));
      await sent("4", "off");
      await closed();
      await userEvent.click(canvas.getByRole("button", { name: "Resume key models-6" }));
      await expect(await screen.findByRole("dialog")).toHaveTextContent("Ana Ruiz uses it.");
      await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Resume" }));
      await sent("6", "active");
      await closed();
    } finally {
      send.mockRestore();
    }
  },
};

/** The key is there once, and only Done closes it. */
export const StaffCreatesKey: Story = {
  render: () => <CodeUseView use={use} people={people} now={now} canCreate />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(fn(answer({ key: "sk-made-up-1", linked: true, recorded: true, expires: "2027-05-16T04:00:00.000Z" }, 201)));
    try {
      const screen = await createFor(canvasElement);
      const box = await screen.findByRole("textbox", { name: "The key" });
      await expect(box).toHaveValue("sk-made-up-1");
      await expect(box).toHaveFocus();
      await expect(send).toHaveBeenCalledWith("/api/admin/router-keys/create", expect.objectContaining({ body: JSON.stringify({ userId: "di", kind: "CODE", lastDay: "2027-05-15" }) }));
      await expect(screen.queryByRole("alert")).toBeNull();
      await expect(screen.getByRole("dialog")).toHaveTextContent("It works until May 15, 2027.");
      await userEvent.keyboard("{Escape}");
      // It may still be fading in.
      await waitFor(() => expect(box).toBeVisible());
      await userEvent.click(screen.getByRole("button", { name: "Copy" }));
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/Copied|didn't let us copy/));
      await userEvent.click(screen.getByRole("button", { name: "Done" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Create key" }));
      await expect(await screen.findByRole("combobox", { name: "Person" })).toHaveValue("");
      await expect(document.body.innerHTML).not.toContain("sk-made-up-1");
    } finally {
      send.mockRestore();
    }
  },
};

export const StaffKeyWithoutLastDay: Story = {
  render: () => <CodeUseView use={use} people={people} now={now} canCreate />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(fn(answer({ key: "sk-made-up-3", linked: true, recorded: true, expires: null }, 201)));
    try {
      const screen = await createFor(canvasElement, undefined, true);
      await expect(await screen.findByRole("textbox", { name: "The key" })).toHaveValue("sk-made-up-3");
      await expect(send).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ body: JSON.stringify({ userId: "di", kind: "CODE", lastDay: null }) }));
      await expect(screen.queryByRole("alert")).toBeNull();
    } finally {
      send.mockRestore();
    }
  },
};

export const StaffKeyNotLinked: Story = {
  render: () => <CodeUseView use={use} people={people} now={now} canCreate />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(fn(answer({ key: "sk-made-up-2", linked: false, recorded: false }, 201)));
    try {
      const screen = await createFor(canvasElement, "Models");
      await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(3));
      await expect(screen.getAllByRole("alert").map(({ textContent }) => textContent)).toEqual([expect.stringContaining("It isn't linked to Di Moss"), expect.stringContaining("The audit log isn't complete"), expect.stringContaining("It has no last day")]);
      await expect(send).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ body: JSON.stringify({ userId: "di", kind: "MODELS", lastDay: "2027-05-15" }) }));
      await expect(screen.getByRole("textbox", { name: "The key" })).toHaveValue("sk-made-up-2");
    } finally {
      send.mockRestore();
    }
  },
};

export const StaffKeyRefused: Story = {
  render: () => <CodeUseView use={use} people={people} now={now} canCreate />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(fn(answer({ message: "The classroom router refused to make a key. Check its settings." }, 502)));
    try {
      const screen = await createFor(canvasElement);
      await expect(await screen.findByRole("alert")).toHaveTextContent("The classroom router refused");
      await expect(screen.queryByRole("textbox", { name: "The key" })).toBeNull();
    } finally {
      send.mockRestore();
    }
  },
};
