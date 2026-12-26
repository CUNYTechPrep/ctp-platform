import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { CodeUseView } from "@/app/admin/tokens/code-use-view";
import { OwnCodeUse } from "@/app/homework/code-use";
import type { CodeUse } from "@/lib/ai/code-use";

const meta = { title: "Pages/CodeUse", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const now = new Date("2027-03-16T12:00:00Z");
const key = (id: string, used: number) => ({ id, name: `code-${id}`, used, limit: 5 });
const use: CodeUse = { state: "ok", keys: [key("1", 1.35), key("2", 3), key("3", 5), key("4", 4.2), key("5", 0)] };
const fellow = (id: string, name: string, keyId: string | null) => ({ id, name, login: `example-${id}`, keyId });
const fellows = [fellow("ana", "Ana Ruiz", "1"), fellow("ben", "Ben Cole", "2"), fellow("cy", "Cy Park", "3"), fellow("di", "Di Moss", null)];

/** Every key, the ones nearest to their budget first. */
export const Staff: Story = {
  render: () => <CodeUseView use={use} fellows={fellows} now={now} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByRole("rowheader").map(({ textContent }) => textContent);
    await expect(rows[0]).toMatch(/Cy Park.*Used up/);
    await expect(rows[1]).toMatch(/Not linked to a fellow.*Close to running out/);
    await expect(rows[2]).toMatch(/Ben Cole.*Runs out around Mar 26/);
    await userEvent.click(canvas.getByRole("button", { name: "Choose who uses key code-4" }));
    const screen = within(document.body);
    await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(screen.getByRole("combobox", { name: "Fellow" }));
    // Whoever has a key already isn't there.
    await expect((await screen.findAllByRole("option")).map(({ textContent }) => textContent)).toEqual(["Nobody", "Di Moss (example-di)"]);
    await userEvent.click(screen.getByRole("option", { name: /Di Moss/ }));
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

export const StaffNotSetUp: Story = { render: () => <CodeUseView use={{ state: "off" }} fellows={fellows} now={now} /> };
export const StaffNoAnswer: Story = { render: () => <CodeUseView use={{ state: "unavailable" }} fellows={fellows} now={now} /> };

/** Only their own key is on the page. */
export const Fellow: Story = {
  render: () => <OwnCodeUse use={use} keyId="2" now={now} />,
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent("$3.00 of $5.00 used, $2.00 left");
    await expect(canvasElement).toHaveTextContent("At this pace it runs out around Mar 26. It starts over on Apr 1.");
  },
};

/** Never a zero when the numbers aren't there. */
export const FellowNotAvailable: Story = {
  render: () => <OwnCodeUse use={{ state: "unavailable" }} keyId="2" now={now} />,
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent("What you used isn't available right now.");
    await expect(canvasElement).not.toHaveTextContent("$");
  },
};
