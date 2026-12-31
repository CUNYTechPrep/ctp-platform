import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { touchFirst } from "@/lib/stories/touch-first";
import type { AskToDraw } from "@/components/homework/describe-drawing";
import { DiagramEditor } from "@/components/homework/diagram-editor";
import type { Diagram } from "@/lib/homework/diagram";
import type { TableChange } from "@/lib/homework/table-changes";
import { drawsInTurn } from "@/lib/stories/replies";

const onDescribe = fn<AskToDraw>();
const onChange = fn<(diagram: Diagram) => void>();
const people: Diagram = { nodes: [{ id: "people", position: { x: 0, y: 0 }, data: { label: "people", kind: "table", columns: ["id", "name"] } }], edges: [] };
const drawn = {
  changes: [
    { do: "add_table" as const, table: "pets", columns: ["id", "name", "person_id"], to: "", label: "", from_column: "", to_column: "" },
    { do: "add_arrow" as const, table: "pets", columns: [], to: "people", label: "", from_column: "person_id", to_column: "id" },
  ],
  leftOut: false,
};
const change = (what: Partial<TableChange> & Pick<TableChange, "do" | "table">): TableChange => ({ columns: [], to: "", label: "", from_column: "", to_column: "", ...what });
/** After the first reply went in, the next one is about what's there then. */
const steps = [drawn.changes, [change({ do: "set_primary_key", table: "pets", columns: ["id"] })], [change({ do: "add_table", table: "visits", columns: ["id", "pet_id"] }), change({ do: "add_arrow", table: "visits", to: "pets", from_column: "pet_id", to_column: "id" })]];
const ASKED = "pets with id, name and person_id. pets.person_id points to people.id";
const BOX = "What to draw";

/** Describing a drawing, inside the editor it changes. */
const meta = {
  title: "Homework/DescribeDrawing",
  component: DiagramEditor,
  args: { initial: people, kinds: ["table"], label: "Your diagram", onChange, onDescribe },
  beforeEach: () => {
    onChange.mockReset();
    onDescribe.mockReset();
    onDescribe.mockImplementation(drawsInTurn(steps));
  },
} satisfies Meta<typeof DiagramEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

async function describeIt(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.type(canvas.getByLabelText(BOX), ASKED);
  await userEvent.click(canvas.getByRole("button", { name: "Draw it" }));
  return canvas;
}

/** Nothing changes until they say so, and Undo takes it back. */
export const DescribeUseAndUndo: Story = {
  parameters: { about: "Type anything and press Draw it, and then Use this. Three replies are written already, whatever you type: a pets table, its primary key, and a visits table." },
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await expect(await canvas.findByText("Add the table pets: id, name, person_id")).toBeVisible();
    await expect(onDescribe).toHaveBeenCalledWith(ASKED, people, []);
    await expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Use this" }));
    await waitFor(() => expect(onChange.mock.lastCall![0]).toMatchObject({ nodes: [{ id: "people" }, { id: "pets" }], edges: [{ source: "pets", target: "people", sourceColumn: "person_id", targetColumn: "id" }] }));
    await expect(canvas.getByLabelText(BOX)).toHaveValue("");
    // The arrow is on the two columns, and each says which end it is.
    await expect(await canvas.findByText("FK")).toBeVisible();
    await expect(canvas.getByText("Arrow: pets.person_id to people.id")).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(onChange.mock.lastCall![0]).toEqual(people));
    await expect(canvas.queryByRole("button", { name: "Undo" })).toBeNull();
    // The log keeps what was asked, and what became of it.
    await expect(within(canvas.getByRole("log")).getByText("Undone.")).toBeVisible();
  },
};

/** The page makes the file itself, with what became of each message. */
export const Downloading: Story = {
  tags: ["!design-system"],
  args: { title: "Tables for a vet's office" },
  play: async ({ canvasElement }) => {
    const click = spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const made = spyOn(URL, "createObjectURL");
    await expect(within(canvasElement).queryByRole("button", { name: "Download this chat" })).toBeNull();
    const canvas = await describeIt(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Use this" }));
    await userEvent.click(canvas.getByRole("button", { name: "Download this chat" }));
    await expect(click).toHaveBeenCalledOnce();
    await expect((click.mock.contexts[0] as HTMLAnchorElement).download).toMatch(/^drawing-tables-for-a-vet-s-office-\d{4}-\d\d-\d\d\.txt$/);
    await expect(await (made.mock.calls[0]![0] as Blob).text()).toContain(`You\n${ASKED}\n\nReply\n- Add the table pets: id, name, person_id\n- Add an arrow from pets.person_id to people.id\nIt's in your drawing.`);
  },
};

/** The next message goes with the ones before it, and takes the place of a change they didn't use. */
export const SayingItBetter: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await canvas.findByRole("button", { name: "Use this" });
    await userEvent.type(canvas.getByLabelText(BOX), "call it animals{Enter}");
    await waitFor(() => expect(onDescribe).toHaveBeenLastCalledWith("call it animals", people, [{ text: ASKED, used: false }]));
    await expect(await canvas.findByText("Not used.")).toBeVisible();
    await waitFor(() => expect(canvas.getAllByRole("button", { name: "Use this" })).toHaveLength(1));
  },
};

/** Moving a table is tidying up. It stays where they put it, and Undo is still there. */
export const UndoAfterMovingATable: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Use this" }));
    await canvas.findByRole("button", { name: "Undo" });
    // The new table is measured first. What someone picks before that can get lost.
    await waitFor(() => expect(canvasElement.querySelector('.ctp-diagram--edit .react-flow__node[data-id="pets"]')).toBeVisible());
    const table = canvasElement.querySelector<HTMLElement>('.ctp-diagram--edit .react-flow__node[data-id="people"]')!;
    table.focus();
    await userEvent.keyboard("{Enter}");
    // Only a table that's picked moves, and that takes a moment.
    await waitFor(() => expect(table).toHaveClass("selected"));
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(onChange.mock.lastCall![0].nodes[0]!.position.y).toBeGreaterThan(0));
    const { position } = onChange.mock.lastCall![0].nodes[0]!;
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(onChange.mock.lastCall![0]).toEqual({ nodes: [{ ...people.nodes[0], position }], edges: [] }));
  },
};

/** A double click on a table goes to its form. The chat, and what they were typing in it, is still there after. */
export const ChatAndPalette: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await canvas.findByRole("button", { name: "Use this" });
    await userEvent.type(canvas.getByLabelText(BOX), "and a vets table");
    await expect(canvas.queryByRole("form")).toBeNull();
    const table = canvasElement.querySelector<HTMLElement>('.ctp-diagram--edit .react-flow__node[data-id="people"]')!;
    await userEvent.click(table);
    await expect(canvas.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
    await userEvent.dblClick(table);
    await expect(canvas.getByRole("tab", { name: "Palette" })).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByRole("form", { name: /^Change people/ })).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Name" })).toHaveFocus();
    await userEvent.keyboard("owners{Enter}");
    await waitFor(() => expect(onChange.mock.lastCall![0].nodes[0]!.data.label).toBe("owners"));
    // Saving leaves the form open, and a click on an empty spot closes it.
    await expect(canvas.getByRole("form", { name: /^Change owners/ })).toBeVisible();
    await userEvent.click(canvasElement.querySelector(".ctp-diagram--edit .react-flow__pane")!);
    await waitFor(() => expect(canvas.getByRole("form", { name: /^Add a table/ })).toBeVisible());
    // Palette is open now, so one click is enough.
    await userEvent.click(table);
    await expect(canvas.getByRole("form", { name: /^Change owners/ })).toBeVisible();

    await userEvent.click(canvas.getByRole("tab", { name: "Chat" }));
    await expect(canvas.getByLabelText(BOX)).toHaveValue("and a vets table");
    await expect(canvas.getByRole("button", { name: "Use this" })).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Everything in the diagram" })).getByText("owners (table: id, name)")).toBeInTheDocument();
  },
};

/** Moving a table isn't a click, so they stay in the chat. The keyboard picks it, moves it and takes it away. */
export const MovingStaysInTheChat: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = canvasElement.querySelector<HTMLElement>('.ctp-diagram--edit .react-flow__node[data-id="people"]')!;
    await waitFor(() => expect(table).toBeVisible());
    const { left, top } = table.getBoundingClientRect();
    const at = (by: number) => ({ clientX: left + 20 + by, clientY: top + 12 + by, view: window, bubbles: true });
    await fireEvent.mouseDown(table, at(0));
    for (const step of [5, 23, 47]) await fireEvent.mouseMove(window, at(step));
    await fireEvent.mouseUp(window, at(47));
    await waitFor(() => expect(onChange.mock.lastCall?.[0].nodes[0]!.position.x).toBeGreaterThan(0));
    await expect(canvas.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
    table.focus();
    await userEvent.keyboard("{Enter}{Delete}");
    await waitFor(() => expect(onChange.mock.lastCall![0].nodes).toEqual([]));
  },
};

export const LookingItOver: Story = {
  parameters: { about: "Type anything and press Draw it. Part of the reply is something the fellow didn't say, so it's left out, and the chat says so." },
  beforeEach: () => {
    onDescribe.mockImplementation(drawsInTurn(steps, true));
  },
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await expect(await canvas.findByText(/you didn't say, so it's left out/)).toBeVisible();
    await waitFor(() => expect(canvasElement.querySelectorAll(".ctp-diagram--view .react-flow__edge-path")).toHaveLength(1));
  },
};

export const NotUsed: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Don't use it" }));
    await expect(canvas.queryByRole("button", { name: "Use this" })).toBeNull();
    await expect(canvas.getByText("Not used.")).toBeVisible();
    await expect(canvas.getByLabelText(BOX)).toHaveFocus();
    await expect(onChange).not.toHaveBeenCalled();
  },
};

/** Deciding what to draw is the exercise. */
export const AskedWhatToDraw: Story = {
  parameters: { about: "Type anything and press Draw it. The drawing doesn't change, on purpose: deciding what to draw is the fellow's part." },
  beforeEach: () => {
    onDescribe.mockResolvedValue({ changes: [], leftOut: false });
  },
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await expect(await canvas.findByText(/which ones you need is your part/)).toBeVisible();
  },
};

export const PrimaryKey: Story = {
  tags: ["!design-system"],
  beforeEach: () => {
    onDescribe.mockResolvedValue({ changes: [{ do: "set_primary_key", table: "people", columns: ["id"], to: "", label: "", from_column: "", to_column: "" }], leftOut: false });
  },
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await expect(await canvas.findByText("Make id the primary key of people")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Use this" }));
    await waitFor(() => expect(onChange.mock.lastCall![0].nodes[0]!.data.keys).toEqual(["id"]));
    // The drawing hides a table until it knows its size.
    await waitFor(() => expect(canvas.getByText("PK")).toBeVisible());
    await expect(canvas.getByText("people (table: id (primary key), name)")).toBeInTheDocument();
  },
};

/** It says so, instead of saying they didn't describe anything. */
export const CantDrawThat: Story = {
  parameters: { about: "Type anything and press Draw it. The drawing doesn't change, on purpose: this is what the chat says when it can't draw something." },
  beforeEach: () => {
    onDescribe.mockResolvedValue({ changes: [], leftOut: false, cantDraw: true });
  },
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await expect(await canvas.findByText(/I can't draw all of that/)).toBeVisible();
  },
};

/** A system: the pieces, and what goes between them. */
export const DescribeASystem: Story = {
  parameters: { about: "Type anything and press Draw it, and then Use this. Two replies are written already: a browser and a chat server, and then a database." },
  args: { initial: { nodes: [], edges: [] }, kinds: ["box", "browser", "server", "database", "table"] },
  beforeEach: () => {
    onDescribe.mockImplementation(
      drawsInTurn([
        [
          change({ do: "add_piece", table: "browser", piece: "browser" }),
          change({ do: "add_piece", table: "chat server", piece: "server" }),
          change({ do: "add_arrow", table: "browser", to: "chat server", label: "message" }),
        ],
        [change({ do: "add_piece", table: "messages", piece: "database" }), change({ do: "add_arrow", table: "chat server", to: "messages", label: "saves" })],
      ]),
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/the browser sends a message to the chat server/)).toBeVisible();
    await userEvent.type(canvas.getByLabelText(BOX), "The browser sends a message to the chat server{Enter}");
    await expect(await canvas.findByText("Add chat server (server)")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Use this" }));
    await waitFor(() => expect(onChange.mock.lastCall![0]).toMatchObject({ nodes: [{ data: { kind: "browser" } }, { data: { kind: "server" } }], edges: [{ label: "message" }] }));
    await expect(canvas.getByText("Arrow: browser to chat server: message")).toBeInTheDocument();
  },
};

/** Two arrows that go opposite ways, beside, across from and above each other. The words on all of them can be read. */
export const OppositeWays: Story = {
  parameters: { about: "There's no chat here. Drag a piece, and the words on its arrows stay apart." },
  args: {
    onDescribe: undefined,
    kinds: ["box", "server"],
    initial: {
      nodes: [["worker", 0, 200], ["file storage", 280, 0], ["wall page", 560, 0], ["list", 280, 200]].map(([label, x, y]) => ({ id: String(label), position: { x: Number(x), y: Number(y) }, data: { label: String(label), kind: "server" as const } })),
      edges: [["worker", "file storage", "small photo"], ["file storage", "worker", "photo"], ["wall page", "file storage", "ask"], ["file storage", "wall page", "answer"], ["list", "file storage", "up"], ["file storage", "list", "down"]].map(([source, target, label]) => ({ id: `${source}-${target}`, source: source!, target: target!, label })),
    },
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-textwrapper")).toHaveLength(6));
    const boxes = [...canvasElement.querySelectorAll(".react-flow__edge-text")].map((words) => words.getBoundingClientRect());
    for (const [at, a] of boxes.entries()) for (const b of boxes.slice(at + 1)) await expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
  },
};

/** With nobody to describe it to, the forms still do everything. */
export const Out: Story = {
  parameters: { about: "Type anything and press Draw it. The chat can't draw right now, so it points to Palette, and that still works." },
  beforeEach: () => {
    onDescribe.mockResolvedValue({ problem: "This can't draw right now. Try again in a minute, or use the forms under Palette." });
  },
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await expect(await canvas.findByText(/use the forms/)).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: "Palette" }));
    await expect(canvas.getByRole("form", { name: /^Add a table/ })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Remove people" }));
    await waitFor(() => expect(onChange.mock.lastCall![0].nodes).toEqual([]));
  },
};

/** On a phone Enter starts a new line, and only the button sends. */
export const OnAPhone: Story = {
  tags: ["!design-system"],
  beforeEach: touchFirst,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText(BOX), "a visits table{Enter}with a date");
    await expect(onDescribe).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Draw it" }));
    await waitFor(() => expect(onDescribe).toHaveBeenCalledWith("a visits table\nwith a date", expect.anything(), []));
  },
};
