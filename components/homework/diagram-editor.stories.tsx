import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test";

import { DiagramEditor, type DiagramEditorProps } from "@/components/homework/diagram-editor";
import { DiagramView } from "@/components/homework/diagram-view";
import { DIAGRAM_KINDS, type Diagram } from "@/lib/homework/diagram";

const onChange = fn<DiagramEditorProps["onChange"]>();
const first = fn<DiagramEditorProps["onChange"]>();
const latest = () => onChange.mock.lastCall![0];

const cards: Diagram = {
  nodes: [
    { id: "people", position: { x: 0, y: 0 }, data: { label: "people", kind: "table", columns: ["id", "name", "phone"] } },
    { id: "pets", position: { x: 260, y: 0 }, data: { label: "pets", kind: "table", columns: ["id", "name"] } },
  ],
  edges: [{ id: "pets-to-people", source: "pets", target: "people", label: "belongs to" }],
};
const system: Diagram = {
  nodes: [
    { id: "phone", position: { x: 0, y: 80 }, data: { label: "Phone", kind: "browser" } },
    { id: "api", position: { x: 220, y: 80 }, data: { label: "Photo API", kind: "server" } },
    { id: "photos", position: { x: 440, y: 0 }, data: { label: "Photos", kind: "file-storage" } },
    { id: "albums", position: { x: 440, y: 160 }, data: { label: "Albums", kind: "database" } },
  ],
  edges: [
    { id: "1", source: "phone", target: "api", bothWays: true },
    { id: "2", source: "api", target: "photos", label: "saves" },
    { id: "3", source: "api", target: "albums" },
  ],
};

/** One of every shape, with more arrows than there are straight ways for. */
const everyShape: Diagram = {
  nodes: [
    { id: "phone", position: { x: 0, y: 0 }, data: { label: "phone", kind: "browser" } },
    { id: "upload", position: { x: 280, y: 0 }, data: { label: "upload server", kind: "server" } },
    { id: "files", position: { x: 560, y: 0 }, data: { label: "file storage", kind: "file-storage" } },
    { id: "queue", position: { x: 0, y: 200 }, data: { label: "queue", kind: "queue" } },
    { id: "worker", position: { x: 280, y: 200 }, data: { label: "worker", kind: "server" } },
    { id: "wall", position: { x: 560, y: 200 }, data: { label: "wall page", kind: "browser" } },
    { id: "email", position: { x: 0, y: 400 }, data: { label: "email service", kind: "outside-service" } },
    { id: "names", position: { x: 280, y: 400 }, data: { label: "database", kind: "database" } },
    { id: "long", position: { x: 560, y: 400 }, data: { label: "the outside service that checks every photo", kind: "outside-service" } },
  ],
  edges: [
    { id: "1", source: "phone", target: "upload", label: "photo" },
    { id: "2", source: "upload", target: "files", label: "photo" },
    { id: "3", source: "upload", target: "queue", label: "job" },
    { id: "4", source: "queue", target: "worker", label: "job" },
    { id: "5", source: "files", target: "worker", label: "photo" },
    { id: "6", source: "worker", target: "files", label: "small photo" },
    { id: "7", source: "files", target: "wall", label: "small photos" },
    { id: "8", source: "worker", target: "email", label: "done" },
    { id: "9", source: "phone", target: "files" },
    { id: "10", source: "worker", target: "names", bothWays: true },
    { id: "11", source: "wall", target: "long" },
  ],
};

const meta = {
  title: "Homework/DiagramEditor",
  component: DiagramEditor,
  args: { initial: { nodes: [], edges: [] }, kinds: ["table"], label: "Your diagram", onChange },
  beforeEach: () => {
    onChange.mockReset();
  },
} satisfies Meta<typeof DiagramEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A box lands on the grid, by mouse or with the arrow keys, and one from before the grid does too. */
export const LinesUp: Story = {
  parameters: { about: "Drag a table, or pick it and use the arrow keys. It always lands on the grid." },
  args: { initial: { ...cards, nodes: cards.nodes.map((node, at) => (at === 1 ? { ...node, position: { x: 263, y: 190 } } : node)) } },
  play: async ({ canvasElement }) => {
    const box = (id: string) => canvasElement.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
    await waitFor(() => expect(box("people")).toBeVisible());
    await expect(box("pets").style.transform).toBe("translate(260px, 200px)");
    // Looking at it changes nothing that is saved.
    await expect(onChange).not.toHaveBeenCalled();
    const { left, top } = box("people").getBoundingClientRect();
    const at = (x: number, y: number) => ({ clientX: left + 20 + x, clientY: top + 12 + y, view: window, bubbles: true });
    await fireEvent.mouseDown(box("people"), at(0, 0));
    for (const step of [5, 23, 47]) await fireEvent.mouseMove(window, at(step, step));
    await fireEvent.mouseUp(window, at(47, 47));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const dropped = latest().nodes[0]!.position;
    await expect(dropped.x).toBeGreaterThan(0);
    await expect([dropped.x % 20, dropped.y % 20]).toEqual([0, 0]);
    box("people").focus();
    await userEvent.keyboard("{Enter}{ArrowRight}");
    await waitFor(() => expect(latest().nodes[0]!.position).toEqual({ x: dropped.x + 20, y: dropped.y }));
  },
};

/** A table goes with its arrows, and Undo brings all of it back. What they moved since stays there. */
export const PuttingBack: Story = {
  tags: ["!design-system"],
  args: { initial: cards },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = (id: string) => canvasElement.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
    const list = canvas.getByRole("list", { name: "Everything in the diagram" });
    await waitFor(() => expect(box("people")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Remove pets" }));
    await waitFor(() => expect(latest()).toMatchObject({ nodes: [{ id: "people" }], edges: [] }));
    await expect(list).toHaveFocus();
    const undo = () => canvas.getByRole("button", { name: "Undo" });
    await expect(undo().closest("[role=status]")).toHaveTextContent("Removed pets.");
    // It's in sight at the top of the editor too, with the forms and the list below the screen.
    canvasElement.style.paddingBottom = "100vh";
    window.scrollTo(0, 0);
    await expect(list.getBoundingClientRect().bottom).toBeGreaterThan(window.innerHeight);
    await expect(undo().getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    canvasElement.style.paddingBottom = "";
    box("people").focus();
    await userEvent.keyboard("{Enter}{ArrowRight}");
    await waitFor(() => expect(latest().nodes[0]!.position.x).toBe(20));
    // A form that's open stays open, with what's typed in it.
    await userEvent.click(canvas.getByRole("button", { name: "Change people" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Primary key (optional)" }), "id");
    await userEvent.click(undo());
    await waitFor(() => expect(latest()).toEqual({ ...cards, nodes: [{ ...cards.nodes[0], position: { x: 20, y: 0 } }, cards.nodes[1]] }));
    await expect(canvas.getByRole("textbox", { name: "Primary key (optional)" })).toHaveValue("id");
    await expect(canvas.queryByRole("button", { name: "Undo" })).toBeNull();

    // The same after the Delete key.
    await waitFor(() => expect(box("pets")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    box("pets").focus();
    await userEvent.keyboard("{Enter}{Delete}");
    await waitFor(() => expect(latest().nodes).toHaveLength(1));
    await userEvent.click(await canvas.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(latest()).toMatchObject({ nodes: [{ id: "people" }, { id: "pets" }], edges: cards.edges }));
  },
};

/** Everything here works with the forms alone, so nobody needs a mouse. */
export const DrawingTables: Story = {
  parameters: { about: "An empty drawing. Type a name under Palette and press Add." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const add = async (name: string, columns: string, key = "") => {
      await userEvent.type(canvas.getByLabelText("Name"), name);
      await userEvent.type(canvas.getByLabelText("Columns, one on each line"), columns);
      if (key) await userEvent.type(canvas.getByLabelText("Primary key (optional)"), key);
      await userEvent.click(canvas.getByRole("button", { name: "Add" }));
    };
    await add("people", "id{enter}phone", "ID");
    await add("pets", "id{enter}name{enter}{enter}");
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    await expect(latest().nodes.map(({ id, data }) => [id, data.columns])).toEqual([["people", ["id", "phone"]], ["pets", ["id", "name"]]]);
    await expect(latest().nodes.map(({ data }) => data.keys)).toEqual([["id"], undefined]);
    await expect(canvas.queryByRole("group", { name: "Kind" })).toBeNull();

    const pick = async (box: string, option: string) => {
      await userEvent.click(canvas.getByRole("combobox", { name: box }));
      await userEvent.click(await within(document.body).findByRole("option", { name: option }));
      await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
    };
    await pick("From", "pets");
    await pick("To", "people");
    await userEvent.type(canvas.getByLabelText("What it says (optional)"), "belongs to");
    await userEvent.click(canvas.getByRole("button", { name: "Add arrow" }));
    await waitFor(() => expect(latest().edges).toEqual([{ id: "pets-to-people", source: "pets", target: "people", label: "belongs to" }]));
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(1));

    // The same arrow again says why nothing happened.
    await pick("To", "people");
    await userEvent.click(canvas.getByRole("button", { name: "Add arrow" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("already there");
    // And what they picked is still there.
    await expect(canvas.getByRole("combobox", { name: "To" })).toHaveTextContent("people");
    await expect(latest().edges).toHaveLength(1);
  },
};

/** What can't be kept is said, and stays in the form. */
export const NothingDropped: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [name, columns, key] = ["Name", "Columns, one on each line", "Primary key (optional)"].map((label) => canvas.getByLabelText<HTMLInputElement>(label)) as [HTMLInputElement, HTMLInputElement, HTMLInputElement];
    const add = () => userEvent.click(canvas.getByRole("button", { name: "Add" }));
    await userEvent.type(name, "pets");
    await userEvent.type(columns, "id{enter}name{enter}name");
    await userEvent.type(key, "pet_id");
    await add();
    await expect(await canvas.findByRole("alert")).toHaveTextContent("“name” is there twice");
    await expect([name.value, columns.value, key.value]).toEqual(["pets", "id\nname\nname", "pet_id"]);
    await userEvent.type(columns, "s");
    await add();
    await expect(canvas.getByRole("alert")).toHaveTextContent("“pet_id” is in the primary key, but it isn't one of the columns.");
    await expect(onChange).not.toHaveBeenCalled();
    await userEvent.clear(key);
    await userEvent.type(key, "id");
    await add();
    await waitFor(() => expect(latest().nodes[0]!.data).toMatchObject({ columns: ["id", "name", "names"], keys: ["id"] }));
    await expect(canvas.queryByRole("alert")).toBeNull();
    await expect(columns).toHaveValue("");
  },
};

/** Removing a box takes its arrows with it. */
export const ChangingAndRemoving: Story = {
  parameters: { about: "Double-click a table or the arrow to change it. Removing a table takes its arrows with it." },
  args: { initial: cards },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Change pets" }));
    const name = canvas.getByRole("textbox", { name: "Name" });
    await expect(name).toHaveFocus();
    await userEvent.clear(name);
    await userEvent.type(name, "animals");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(latest().nodes[1]).toEqual({ ...cards.nodes[1], data: { ...cards.nodes[1]!.data, label: "animals" } }));
    // Saving leaves the form open, for the next change. A click next to the boxes closes it, and nothing is picked then.
    const form = () => canvas.queryByRole("form", { name: /^Change animals/ });
    await expect(within(form()!).getByText("Saved")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Close" })).toBeVisible();
    await userEvent.type(name, " here");
    await expect(within(form()!).queryByText("Saved")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(latest().nodes[1]!.data.label).toBe("animals here"));
    await expect(form()).toBeVisible();
    await userEvent.click(canvasElement.querySelector(".react-flow__pane")!);
    await waitFor(() => expect(form()).toBeNull());
    await expect(canvasElement.querySelector(".react-flow__node.selected")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Remove people" }));
    await waitFor(() => expect(latest()).toMatchObject({ nodes: [{ id: "pets" }], edges: [] }));
  },
};

/** A double click opens the form. After that one click goes to the next thing, and what they changed is kept. */
export const DoubleClickToChange: Story = {
  tags: ["!design-system"],
  args: { initial: cards },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = (id: string) => canvasElement.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
    const dots = (id: string) => getComputedStyle(table(id).querySelector(".react-flow__handle")!).opacity;
    const box = (name: string) => canvas.getByRole<HTMLInputElement>("textbox", { name });
    await waitFor(() => expect(table("pets")).toBeVisible());
    await expect([dots("pets"), dots("people")]).toEqual(["0", "0"]);
    await userEvent.type(box("Name"), "vets");

    // One click only picks it.
    await userEvent.click(table("pets"));
    await expect(canvas.queryByRole("form", { name: /^Change/ })).toBeNull();
    await expect(box("Name")).toHaveValue("vets");
    await expect([dots("pets"), dots("people")]).toEqual(["1", "0"]);
    await userEvent.dblClick(table("pets"));
    await expect(box("Name")).toHaveFocus();
    await expect([dots("pets"), dots("people")]).toEqual(["1", "0"]);
    // Its name is selected, so typing is renaming.
    await userEvent.keyboard("animals");
    await userEvent.click(table("people"));
    await waitFor(() => expect(latest().nodes.map(({ data }) => data.label)).toEqual(["people", "animals"]));
    await expect(box("Name")).toHaveValue("people");

    // What can't be kept stays in front of them.
    await userEvent.clear(box("Name"));
    await userEvent.click(table("pets"));
    await expect(await canvas.findByText("It needs a name.")).toBeVisible();
    await expect(canvas.getByRole("form", { name: /^Change people/ })).toBeVisible();
    await waitFor(() => expect(table("people")).toHaveClass("selected"));

    // And what they were adding before is still there.
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(box("Name")).toHaveValue("vets");
    await expect(latest().nodes[0]!.data.label).toBe("people");
  },
};

/** An arrow opens too, with what it says and where it goes. */
export const ChangingAnArrow: Story = {
  tags: ["!design-system"],
  args: { initial: cards },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector(".react-flow__edge")).not.toBeNull());
    await fireEvent.dblClick(canvasElement.querySelector(".react-flow__edge")!);
    await expect(canvas.getByRole("form", { name: /^Change the arrow from pets to people/ })).toBeVisible();
    const says = canvas.getByRole("textbox", { name: "What it says (optional)" });
    await expect(says).toHaveFocus();
    await userEvent.keyboard("lives with");
    await userEvent.click(canvas.getByRole("checkbox", { name: "It goes both ways" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(latest().edges).toEqual([{ id: "pets-to-people", source: "pets", target: "people", label: "lives with", bothWays: true }]));

    await expect(canvas.getByRole("form", { name: /^Change the arrow/ })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(latest().edges).toEqual([]));
    await expect(canvas.getByRole("form", { name: /^Add an arrow/ })).toBeVisible();
  },
};

/** From a dot on the table they clicked to one on another. The other one shows its dots while they drag. */
export const DrawingAnArrow: Story = {
  parameters: { about: "Click a table, and drag from one of its dots to the other table." },
  args: { initial: { ...cards, edges: [] } },
  play: async ({ canvasElement }) => {
    const table = (id: string) => canvasElement.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
    const dot = (id: string, handle: string) => table(id).querySelector<HTMLElement>(`[data-handleid="${handle}"]`)!;
    const middle = (element: HTMLElement) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return { clientX: left + width / 2, clientY: top + height / 2, view: window, bubbles: true, button: 0 };
    };
    await waitFor(() => expect(table("pets")).toBeVisible());
    await userEvent.click(table("pets"));
    const [from, to] = [middle(dot("pets", "left:name")), middle(dot("people", "right:id"))];
    await fireEvent.mouseDown(dot("pets", "left:name"), from);
    await fireEvent.mouseMove(document, { ...from, clientX: from.clientX - 20 });
    await waitFor(() => expect(getComputedStyle(dot("people", "right:id")).opacity).toBe("1"));
    // It has the same right angles as the arrow it becomes, and no long curve.
    await waitFor(() => expect(canvasElement.querySelector(".react-flow__connection-path")).toHaveAttribute("d", expect.stringMatching(/^[^C]+$/)));
    await fireEvent.mouseMove(document, to);
    await fireEvent.mouseUp(document, to);
    await waitFor(() => expect(latest().edges).toEqual([{ id: "pets-to-people", source: "pets", target: "people", sourceColumn: "name", targetColumn: "id" }]));
    await waitFor(() => expect(getComputedStyle(dot("people", "right:id")).opacity).toBe("0"));
  },
};

/** The Delete key only takes away from the drawing they're in. */
export const TwoDrawings: Story = {
  tags: ["!design-system"],
  args: { initial: cards },
  render: (args) => (
    <div className="grid gap-6">
      <DiagramEditor {...args} label="First" onChange={first} />
      <DiagramEditor {...args} label="Second" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    first.mockReset();
    const [one, two] = ["First", "Second"].map((name) => canvasElement.querySelector<HTMLElement>(`[role="group"][aria-label^="${name}."]`)!);
    const pets = (drawing: HTMLElement) => drawing.querySelector<HTMLElement>('[data-id="pets"]')!;
    await waitFor(() => expect(pets(two!)).toBeVisible());
    await userEvent.click(pets(one!));
    await userEvent.click(pets(two!));
    await waitFor(() => expect(pets(one!)).toHaveClass("selected"));
    // In the name's box these are about the name. Out of it, they're about the table.
    await userEvent.dblClick(pets(two!));
    await expect(two!.parentElement!.parentElement!.querySelector("input")).toHaveFocus();
    await userEvent.keyboard("{Delete}");
    await expect(pets(two!)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(two).toHaveFocus();
    await userEvent.keyboard("{Delete}");
    await waitFor(() => expect(latest()).toMatchObject({ nodes: [{ id: "people" }], edges: [] }));
    await expect(pets(one!)).toBeVisible();
    await expect(first).not.toHaveBeenCalled();
    await expect(two).toHaveFocus();
  },
};

/** A drawing to look at lets a finger scroll past it, and opens bigger. */
export const LookingAtOne: Story = {
  parameters: { about: "For reading, so nothing in it can be changed. The button opens it bigger." },
  render: () => <DiagramView diagram={everyShape} caption="The photo wall" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector(".react-flow__pane")).not.toBeNull());
    await expect(getComputedStyle(canvasElement.querySelector(".react-flow__pane")!).touchAction).toBe("auto");
    await userEvent.click(canvas.getByRole("button", { name: "See it bigger: The photo wall" }));
    const bigger = await within(document.body).findByRole("dialog", { name: "The photo wall" });
    await waitFor(() => expect(bigger.querySelectorAll(".react-flow__edge-path")).toHaveLength(everyShape.edges.length));
    // Here a finger moves the drawing.
    await expect(getComputedStyle(bigger.querySelector(".react-flow__pane")!).touchAction).toBe("none");
    await waitFor(() => expect(within(bigger).getByRole("button", { name: /zoom in/i })).toBeVisible());
  },
};

export const EveryPiece: Story = {
  parameters: { about: "A system. Pick a kind of piece, give it a name and press Add." },
  args: { initial: system, kinds: DIAGRAM_KINDS.filter((kind) => kind !== "store") },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Queue" }));
    await userEvent.type(canvas.getByLabelText("Name"), "Resize jobs");
    await userEvent.click(canvas.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(latest().nodes.at(-1)!.data).toEqual({ label: "Resize jobs", kind: "queue" }));
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(3));
  },
};

/** A foreign key: the arrow is on two columns, and it lets go of one that's gone. */
export const ColumnToColumn: Story = {
  parameters: { about: "Add an arrow under Palette and pick a column at each end. The columns then say PK and FK." },
  args: { initial: { nodes: [cards.nodes[0]!, { ...cards.nodes[1]!, data: { ...cards.nodes[1]!.data, columns: ["id", "person_id"] } }], edges: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pick = async (box: string, option: string) => {
      await userEvent.click(await canvas.findByRole("combobox", { name: box }));
      await userEvent.click(await within(document.body).findByRole("option", { name: option }));
      await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
    };
    await pick("From", "pets");
    await pick("From column", "person_id");
    await pick("To", "people");
    await pick("To column", "id");
    await userEvent.click(canvas.getByRole("button", { name: "Add arrow" }));
    await waitFor(() => expect(latest().edges).toEqual([{ id: "pets-to-people", source: "pets", target: "people", sourceColumn: "person_id", targetColumn: "id" }]));
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(1));
    await expect(canvas.getByText("FK")).toBeVisible();
    // The colored row is the last one, and stays inside the table's round corners.
    const row = getComputedStyle(canvas.getByText("FK").closest("li")!);
    await expect([row.borderBottomLeftRadius, row.borderBottomRightRadius]).toEqual(["11px", "11px"]);
    await expect(canvas.getByText("pets.person_id to people.id")).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Change pets" }));
    const columns = canvas.getByRole("textbox", { name: "Columns, one on each line" });
    await userEvent.clear(columns);
    await userEvent.type(columns, "id");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(latest().edges).toEqual([{ id: "pets-to-people", source: "pets", target: "people", targetColumn: "id" }]));
    await waitFor(() => expect(canvas.queryByText("FK")).toBeNull());
    await expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(1);
  },
};

/** Queues, pages, files and outside services look like what they are, and no arrow goes behind a box. */
export const EveryShape: Story = {
  parameters: { about: "Each kind of piece has its own shape. Drag them, or double-click one to change it." },
  args: { initial: everyShape, kinds: DIAGRAM_KINDS.filter((kind) => kind !== "store") },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(everyShape.edges.length));
    const shapes = [...canvasElement.querySelectorAll<HTMLElement>("[data-shape]")].map(({ dataset }) => dataset.shape);
    await expect(shapes).toEqual(["window", "box", "pages", "pipe", "box", "window", "cloud", "cylinder", "cloud"]);
  },
};
