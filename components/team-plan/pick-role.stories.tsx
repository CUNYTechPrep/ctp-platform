import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { Toaster } from "../ui/sonner";
import { PickRole } from "./pick-role";

const put = createFetchStub(() => jsonResponse({ ok: true }));
const body = () => JSON.parse(String((put.spy.mock.calls as unknown as [string, RequestInit][])[0]![1].body)) as unknown;

const meta = {
  title: "Team plan/PickRole",
  component: PickRole,
  args: { teamId: "owls", sprint: 3, role: { id: "TPM", name: "TPM" }, holder: { member: "ben", name: "Ben Cole" }, people: [{ member: "ana", name: "Ana Lima", you: false }, { member: "ben", name: "Ben Cole", you: false }, { member: "maya", name: "Maya Okafor", you: true }] },
  decorators: [(Story) => <div className="max-w-2xl"><Story /><Toaster /></div>],
  beforeEach: put.install,
} satisfies Meta<typeof PickRole>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It saves as soon as someone is picked, and says who was there before. */
export const PicksSomeone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("combobox", { name: "TPM in Sprint 3" });
    await userEvent.click(box);
    await userEvent.click(await within(document.body).findByRole("option", { name: "Maya Okafor (you)" }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(body()).toEqual({ teamId: "owls", sprint: 3, role: "TPM", member: "maya", seen: "ben", gives: [] });
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    await expect(await within(document.body).findByText("Maya Okafor has TPM in Sprint 3")).toBeInTheDocument();
    await waitFor(() => expect(box).toHaveFocus());
    // The list is closed for good a moment later.
    await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
  },
};

/** Keys only save once a name is picked in the open list. Before, an arrow or a letter in the closed one saved the next name. */
export const WithTheKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole("combobox", { name: "TPM in Sprint 3" });
    const list = within(document.body);
    for (const key of ["{ArrowDown}", "{ArrowUp}", "m"]) {
      box.focus();
      await userEvent.keyboard(key);
      await waitFor(() => expect(list.getByRole("listbox")).toBeVisible());
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(list.queryByRole("listbox")).toBeNull());
    }
    await expect(put.spy).not.toHaveBeenCalled();
    await expect(box).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(list.getByRole("option", { name: "Ben Cole" })).toHaveFocus());
    await userEvent.keyboard("{Home}{Enter}");
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(body()).toEqual({ teamId: "owls", sprint: 3, role: "TPM", member: null, seen: "ben", gives: [] });
    await waitFor(() => expect(box).toHaveFocus());
    // The list is closed for good a moment later.
    await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
  },
};

/** Whoever had it isn't on the team anymore. */
export const LeftTheTeam: Story = {
  args: { holder: { member: null, name: "Gus Hale" } },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByRole("combobox", { name: "TPM in Sprint 3" })).toHaveTextContent("Gus Hale (not on the team now)"),
};
