import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { ResyncButton } from "@/components/homework/resync-button";

const request = fn<typeof fetch>();
const meta = {
  title: "Homework/ResyncButton",
  component: ResyncButton,
  args: { semesterId: "spring", semester: null },
  beforeEach: () => {
    const real = globalThis.fetch;
    request.mockReset();
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => (String(input).includes("/resync") ? request(input, init) : real(input, init))) as typeof fetch;
    return () => {
      globalThis.fetch = real;
    };
  },
} satisfies Meta<typeof ResyncButton>;
export default meta;
type Story = StoryObj<typeof meta>;

/** It says what came in, and what waits for Publish now. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    request.mockResolvedValue(Response.json({ ok: true, commit: "3f9ac21", same: 9, problems: [{ versionId: "a", week: 3, title: "Coat check", change: "new", waits: false }, { versionId: "b", week: 2, title: "Two notebooks", change: "changed", waits: true }] }));
    await userEvent.click(canvas.getByRole("button", { name: "Resync" }));
    await expect(await canvas.findByText("Up to date with commit 3f9ac21. 9 stayed the same.")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Week 2, Two notebooks" })).toHaveAttribute("href", "/admin/homework/b");
    await expect(canvas.getByText(/waits for Publish now/)).toBeInTheDocument();
    await expect(JSON.parse(String(request.mock.calls[0]![1]!.body))).toEqual({ semesterId: "spring" });
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
  },
};

/** Nothing comes in before the check in the repo has passed. */
export const CheckFailed: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    request.mockResolvedValue(Response.json({ error: "conflict", message: "“Check homework” didn't pass on the newest commit. Its page on GitHub says what's wrong." }, { status: 409 }));
    await userEvent.click(canvas.getByRole("button", { name: "Resync" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("didn't pass on the newest commit");
  },
};

export const NothingNew: Story = {
  args: { semester: "Spring" },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    request.mockResolvedValue(Response.json({ ok: true, commit: "3f9ac21", same: 11, problems: [] }));
    await userEvent.click(canvas.getByRole("button", { name: "Resync spring" }));
    await expect(await canvas.findByText(/Nothing changed since the last time/)).toBeInTheDocument();
  },
};
