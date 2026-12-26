import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { CodeUseView } from "@/app/admin/tokens/code-use-view";
import type { CodeUse } from "@/lib/ai/code-use";

const meta = { title: "Pages/CodeUse", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const now = new Date("2027-03-16T12:00:00Z");
const key = (id: string, used: number) => ({ id, name: `code-${id}`, used, limit: 5 });
const use: CodeUse = { state: "ok", keys: [key("1", 1.35), key("2", 3), key("3", 5), key("4", 4.2), key("5", 0)], models: [{ id: "6", name: "models-6" }, { id: "7", name: "models-7" }] };
const fellow = (id: string, name: string, keys: string[], active = true) => ({ id, name, login: `example-${id}`, keys, active });
const fellows = [fellow("ana", "Ana Ruiz", ["1", "6"]), fellow("ben", "Ben Cole", ["2"]), fellow("cy", "Cy Park", ["3"], false), fellow("di", "Di Moss", [])];

/** Every key, the ones nearest to their budget first. */
export const Staff: Story = {
  render: () => <CodeUseView use={use} fellows={fellows} now={now} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByRole("rowheader").map(({ textContent }) => textContent);
    await expect(rows[0]).toMatch(/Cy Park.*Used up/);
    await expect(rows[1]).toMatch(/Not linked to a fellow.*Close to running out/);
    await expect(rows[2]).toMatch(/Ben Cole.*Runs out around Mar 26/);
    const models = within(canvas.getByRole("region", { name: "Keys for the models" }));
    await expect(models.getAllByRole("rowheader").map(({ textContent }) => textContent)).toEqual(["Not linked to a fellow", "Ana Ruiz"]);
    await userEvent.click(canvas.getByRole("button", { name: "Choose who uses key code-4" }));
    const screen = within(document.body);
    await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(screen.getByRole("combobox", { name: "Fellow" }));
    // Someone who isn't a fellow anymore isn't there.
    await expect((await screen.findAllByRole("option")).map(({ textContent }) => textContent)).toEqual(["Nobody", "Ana Ruiz (example-ana), has 2 keys", "Ben Cole (example-ben), has a key", "Di Moss (example-di)"]);
    await userEvent.click(screen.getByRole("option", { name: /Di Moss/ }));
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

export const StaffNotSetUp: Story = { render: () => <CodeUseView use={{ state: "off" }} fellows={fellows} now={now} /> };
export const StaffNoAnswer: Story = { render: () => <CodeUseView use={{ state: "unavailable" }} fellows={fellows} now={now} /> };

const answer = (body: unknown, status: number) => async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
async function createFor(canvasElement: HTMLElement, kind?: string) {
  await userEvent.click(within(canvasElement).getByRole("button", { name: "Create key" }));
  const screen = within(document.body);
  const dialog = await screen.findByRole("dialog");
  await expect(within(dialog).getByRole("button", { name: "Create key" })).toBeDisabled();
  await userEvent.click(within(dialog).getByRole("combobox", { name: "Fellow" }));
  await expect((await screen.findAllByRole("option")).map(({ textContent }) => textContent)).toEqual(["Ana Ruiz (example-ana), has 2 keys", "Ben Cole (example-ben), has a key", "Di Moss (example-di)"]);
  await userEvent.click(screen.getByRole("option", { name: /Di Moss/ }));
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  if (kind) {
    await userEvent.click(within(dialog).getByRole("combobox", { name: "What it's for" }));
    await userEvent.click(await screen.findByRole("option", { name: kind }));
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  }
  await userEvent.click(within(dialog).getByRole("button", { name: "Create key" }));
  return screen;
}

/** The key is there once, and only Done closes it. */
export const StaffCreatesKey: Story = {
  render: () => <CodeUseView use={use} fellows={fellows} now={now} canCreate />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(fn(answer({ key: "sk-made-up-1", linked: true }, 201)));
    try {
      const screen = await createFor(canvasElement);
      const box = await screen.findByRole("textbox", { name: "The key" });
      await expect(box).toHaveValue("sk-made-up-1");
      await expect(box).toHaveFocus();
      await expect(send).toHaveBeenCalledWith("/api/admin/router-keys/create", expect.objectContaining({ body: JSON.stringify({ userId: "di", kind: "CODE" }) }));
      await expect(screen.queryByRole("alert")).toBeNull();
      await userEvent.keyboard("{Escape}");
      // It may still be fading in.
      await waitFor(() => expect(box).toBeVisible());
      await userEvent.click(screen.getByRole("button", { name: "Copy" }));
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/Copied|didn't let us copy/));
      await userEvent.click(screen.getByRole("button", { name: "Done" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Create key" }));
      await expect(await screen.findByRole("combobox", { name: "Fellow" })).toHaveTextContent("Pick a fellow");
      await expect(document.body.innerHTML).not.toContain("sk-made-up-1");
    } finally {
      send.mockRestore();
    }
  },
};

export const StaffKeyNotLinked: Story = {
  render: () => <CodeUseView use={use} fellows={fellows} now={now} canCreate />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(fn(answer({ key: "sk-made-up-2", linked: false }, 201)));
    try {
      const screen = await createFor(canvasElement, "Models");
      await expect(await screen.findByRole("alert")).toHaveTextContent("It isn't linked to Di Moss");
      await expect(send).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ body: JSON.stringify({ userId: "di", kind: "MODELS" }) }));
      await expect(screen.getByRole("textbox", { name: "The key" })).toHaveValue("sk-made-up-2");
    } finally {
      send.mockRestore();
    }
  },
};

export const StaffKeyRefused: Story = {
  render: () => <CodeUseView use={use} fellows={fellows} now={now} canCreate />,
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
