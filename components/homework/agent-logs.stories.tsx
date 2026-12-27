import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { AgentLogs } from "@/components/homework/agent-logs";
import type { ChatLine } from "@/lib/homework/interview-state";
import { chatKey } from "@/lib/homework/kept-chat";
import { drawChatKey, type DrawMessage } from "@/lib/homework/kept-draw-chat";
import { sessionKeys } from "@/lib/homework/kept-sessions";

const lines: ChatLine[] = [
  { position: 1, kind: "MESSAGE", text: "What if nobody is coming?", tier: null },
  { position: 2, kind: "ANSWER", text: "Then the printer has nothing to do. Give it `null`.", tier: null },
  { position: 3, kind: "MESSAGE", text: "OK. I'd keep the longest name so far and look at each one.", tier: null },
  { position: 4, kind: "QUESTION", text: "What are you holding before you've looked at anyone?", tier: null },
];
const drawing: DrawMessage[] = [
  { text: "a pets table with id and name", state: "used", answer: { changes: [{ do: "add_table", table: "pets", columns: ["id", "name"], to: "", label: "", from_column: "", to_column: "" }], leftOut: false, cantDraw: false } },
  { text: "and make it nice", state: "open", answer: { changes: [], leftOut: false, cantDraw: false } },
];
const SESSION = "You: Add a search box to the list of parts. Only touch the search file.\n\nAgent: Done, and I changed the whole page.\n\nYou: No, only the search file. Put the rest back.\nPASSWORD=[hidden]";
const WHO = "agent-logs-example";

/** What this browser has, made when the story opens, so the sessions are from now. */
const chats = () => ({
  [chatKey(WHO, "name")]: JSON.stringify(lines),
  [drawChatKey(WHO, "vet", false)]: JSON.stringify([drawing, drawing.slice(0, 1)]),
  [chatKey(WHO, "gone")]: JSON.stringify(lines.slice(0, 2)),
  [`${sessionKeys(WHO)}1`]: JSON.stringify({ text: SESSION, at: new Date().toISOString() }),
  [`${sessionKeys(WHO)}2`]: JSON.stringify({ text: `You: ${"Why does this test fail only on Mondays? ".repeat(30)}`, at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1_000).toISOString() }),
  // Someone else who signs in on this computer.
  [chatKey("someone", "name")]: JSON.stringify([{ position: 1, kind: "MESSAGE", text: "Not yours to read", tier: null }]),
  [`${sessionKeys("someone")}1`]: JSON.stringify({ text: "You: Not yours to read", at: new Date().toISOString() }),
});
const clear = () => Object.keys(chats()).forEach((key) => localStorage.removeItem(key));

const meta = {
  title: "Homework/AgentLogs",
  component: AgentLogs,
  args: {
    logs: {
      userId: WHO,
      homework: [
        { itemId: "name", week: 1, title: "The longest name on the list", href: "/homework/week/1/longest-name", type: "tables" },
        { itemId: "vet", week: 2, title: "Tables for a vet's office", href: "/homework/week/2/vet-office", type: "tables" },
      ],
      entry: { title: "Self-advocacy, week 2", href: "/homework/week/2/self-advocacy-2" },
    },
  },
  beforeEach: () => {
    for (const [key, value] of Object.entries(chats())) localStorage.setItem(key, value);
    return clear;
  },
} satisfies Meta<typeof AgentLogs>;
export default meta;
type Story = StoryObj<typeof meta>;

const rows = async (canvasElement: HTMLElement, name = "Homework chats") => [...(await within(canvasElement).findByRole("list", { name })).children].map((row) => row as HTMLElement);
const sessions = (canvasElement: HTMLElement) => rows(canvasElement, "Coding agent sessions");

export const Kept: Story = {
  play: async ({ canvasElement }) => {
    const all = await rows(canvasElement);
    await expect(all).toHaveLength(4);
    await expect(all[0]).toHaveTextContent("Week 2, drawing chat, diagram 1");
    await expect(all[0]).toHaveTextContent("2 messages from you");
    await expect(all[1]).toHaveTextContent("1 message from you");
    await expect(within(all[2]!).getByRole("link", { name: "The longest name on the list" })).toHaveAttribute("href", "/homework/week/1/longest-name");
    // Nothing to open, so it isn't a link.
    await expect(all[3]).toHaveTextContent("Homework you can't open now");
    await expect(within(all[3]!).queryByRole("link")).toBeNull();
    await expect(await sessions(canvasElement)).toHaveLength(2);
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/we can miss some/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Self-advocacy, week 2" })).toHaveAttribute("href", "/homework/week/2/self-advocacy-2");
    await expect(canvas.queryByText(/Not yours to read/)).toBeNull();
  },
};

export const ReadAndCopy: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const copy = spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const row = within((await rows(canvasElement))[2]!);
    row.getByRole("button", { name: "Read interviewer chat, The longest name on the list" }).focus();
    await userEvent.keyboard("{Enter}");
    const chat = within(row.getByRole("region", { name: "interviewer chat, The longest name on the list" }));
    await expect(chat.getAllByRole("listitem")).toHaveLength(4);
    await userEvent.click(chat.getByRole("button", { name: "Copy message 3, You" }));
    await expect(copy).toHaveBeenLastCalledWith(lines[2]!.text);
    await waitFor(() => expect(row.getByRole("status")).toHaveTextContent("Copied."));
    await userEvent.click(row.getByRole("button", { name: /^Copy all of/ }));
    await expect(copy).toHaveBeenLastCalledWith(expect.stringContaining("You\nWhat if nobody is coming?\n\nInterviewer\nThen the printer"));
    const close = row.getByRole("button", { name: /^Close/ });
    await userEvent.click(close);
    await expect(row.queryByRole("region")).toBeNull();
    await expect(close).toHaveFocus();
  },
};

export const OpenDrawing: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const row = within((await rows(canvasElement))[0]!);
    await userEvent.click(row.getByRole("button", { name: /^Read/ }));
    await expect(row.getByText(/It's in your drawing/)).toBeVisible();
    await expect(row.getByText(/Say which tables you want/)).toBeVisible();
  },
};

export const OpenSession: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const copy = spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const row = within((await sessions(canvasElement))[0]!);
    await userEvent.click(row.getByRole("button", { name: /^Read session from/ }));
    // The way the entry's box for turns has it.
    await userEvent.click(row.getByRole("button", { name: "Copy message 2, Agent" }));
    await expect(copy).toHaveBeenLastCalledWith("Agent: Done, and I changed the whole page.");
    await userEvent.click(row.getByRole("button", { name: /^Copy all/ }));
    await expect(copy).toHaveBeenLastCalledWith(SESSION);
  },
};

export const DeleteASession: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const page = within(document.body);
    const remove = within((await sessions(canvasElement))[0]!).getByRole("button", { name: /^Delete session from/ });
    await userEvent.click(remove);
    await userEvent.click(await page.findByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
    await expect(await sessions(canvasElement)).toHaveLength(2);
    await userEvent.click(remove);
    await userEvent.click(await page.findByRole("button", { name: "Delete it" }));
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
    const canvas = within(canvasElement);
    await expect(canvas.getByText("The session is deleted.")).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("heading", { name: "Coding agent sessions" })).toHaveFocus());
    await expect(await sessions(canvasElement)).toHaveLength(1);
    await expect(localStorage.getItem(`${sessionKeys(WHO)}1`)).toBeNull();
    // Only that one: the chats and the other account's are still there.
    await expect(await rows(canvasElement)).toHaveLength(4);
    await expect(localStorage.getItem(`${sessionKeys("someone")}1`)).not.toBeNull();
  },
};

export const Downloaded: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const made = spyOn(URL, "createObjectURL").mockReturnValue("#file");
    const click = spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const text = async () => (made.mock.lastCall![0] as Blob).text();
    await userEvent.click(within((await rows(canvasElement))[2]!).getByRole("button", { name: /^Download/ }));
    await expect(await text()).toMatch(/^The longest name on the list\nChat with the interviewer, downloaded /);
    await userEvent.click(within((await sessions(canvasElement))[0]!).getByRole("button", { name: /^Download/ }));
    await expect(await text()).toContain(SESSION);
    await expect(click).toHaveBeenCalledTimes(2);
  },
};

export const NoneYet: Story = {
  args: { logs: { userId: "agent-logs-none", homework: [], entry: null } },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(/No chats in this browser yet/)).toBeVisible();
    await expect(within(canvasElement).getByText("No sessions in this browser.")).toBeVisible();
  },
};

/** A browser that lets no page keep anything. */
export const StorageBlocked: Story = {
  tags: ["!design-system"],
  beforeEach: () => {
    const blocked = spyOn(Storage.prototype, "key").mockImplementation(() => {
      throw new DOMException("Not allowed", "SecurityError");
    });
    return () => blocked.mockRestore();
  },
  play: async ({ canvasElement }) => expect(await within(canvasElement).findByText(/doesn't let this page keep anything/)).toBeVisible(),
};
