import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { CodeUseView } from "@/app/admin/tokens/code-use-view";
import type { CodeUse } from "@/lib/ai/code-use";
import type { KeyPart, TokenLimit } from "@/lib/ai/limit-names";
import type { KeyHolder } from "@/lib/ai/key-owner";

const meta = { title: "Pages/CodeUse", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const now = new Date("2027-03-16T12:00:00Z");
const key = (id: string, used: number) => ({ id, name: `code-${id}`, used, limit: 10 });
const use: CodeUse = { state: "ok", keys: [{ ...key("1", 2.7), expires: "2027-05-16T04:00:00.000Z" }, { ...key("2", 6), expires: "2027-03-01T05:00:00.000Z" }, key("3", 10), key("4", 8.4), key("5", 0)], models: [{ id: "6", name: "models-6", state: "paused" }, { id: "7", name: "models-7" }] };
const person = (id: string, name: string, as: KeyHolder["as"], keys: string[]): KeyHolder => ({ id, name, handle: `example-${id}`, as, mine: true, may: ["code", "generate", "summarize"], keys });
const people = [person("ana", "Ana Ruiz", "Fellow", ["1", "6"]), person("ben", "Ben Cole", "TA", ["2"]), person("cy", "Cy Park", null, ["3"]), person("di", "Di Moss", "Staff", [])];
const optionsIn = (screen: { getAllByRole: (role: "option") => HTMLElement[] }) => screen.getAllByRole("option").map(({ textContent }) => textContent);

/** A key from before can do more than its owner may use now. */
export const MoreThanTheyMayUse: Story = {
  render: () => <CodeUseView use={{ state: "ok", keys: [{ ...key("1", 2.7), can: ["code"] }], models: [{ id: "6", name: "models-6", can: ["generate", "speak"] }, { id: "7", name: "models-7", can: [] }] }} people={people} now={now} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Also works for something Ana Ruiz may not use now: Speech. Take it away on People to take it off the key.")).toBeVisible();
    await expect(canvas.getByText("For Claude Code")).toBeVisible();
    await expect(canvas.getByText("For nothing anymore")).toBeVisible();
  },
};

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
    await userEvent.click(canvas.getByRole("button", { name: "Choose who owns key code-4" }));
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

const owls = (keys: KeyHolder["environments"] = {}): KeyHolder => ({ id: "owls", name: "Night Owls", handle: "C12, Spring", as: "Team", mine: true, may: ["generate", "speak"], keys: Object.keys(keys), environments: keys });
const sentTo = (post: { mock: { calls: unknown[][] } }) => (post.mock.calls as [string, RequestInit][]).filter(([url]) => !url.includes("check=1")).map(([url, init]) => [url, JSON.parse(String(init.body)) as unknown]);

/** Before it's saved, the window says what the key works for that its next owner may not use. The server can know of more. */
export const ForSomeoneElse: Story = {
  render: () => <CodeUseView use={{ state: "ok", keys: [], models: [{ id: "7", name: "models-7", can: ["generate", "speak"] }] }} people={people} now={now} />,
  play: async ({ canvasElement }) => {
    const answers = [Response.json({ message: "This key also works for more.", beyond: ["image", "speak"] }, { status: 409 }), new Response("{}")];
    const post = spyOn(window, "fetch").mockImplementation(async () => answers.shift()!);
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Choose who owns key models-7" }));
      const box = screen.getByRole("combobox", { name: "Person" });
      await userEvent.clear(box);
      await userEvent.type(box, "ben{Enter}");
      await waitFor(() => expect(screen.getByText(/^This key also works for Speech, and Ben Cole may not use that now\./)).toBeVisible());
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await expect(await screen.findByText(/^This key also works for Making images and Speech, and Ben Cole/)).toBeInTheDocument();
      await userEvent.click(await screen.findByRole("button", { name: "Save" }));
      await waitFor(() => expect(sentTo(post).map(([, body]) => (body as { told: string[] }).told)).toEqual([["speak"], ["image", "speak"]]));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    } finally {
      post.mockRestore();
    }
  },
};

/** A team owns a key for a site of its project. Only a key for the models can be a team's. */
export const TeamKey: Story = {
  render: () => <CodeUseView use={use} canStop people={[person("ana", "Ana Ruiz", "Fellow", ["1", "7"]), owls({ "6": "STAGING" })]} now={now} />,
  play: async ({ canvasElement }) => {
    const post = spyOn(window, "fetch").mockImplementation(async () => new Response("{}"));
    const canvas = within(canvasElement);
    const screen = within(document.body);
    const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    try {
      await expect(canvas.getByRole("rowheader", { name: "Night Owls Team, C12, Spring" })).toBeVisible();
      await expect(canvas.getByRole("cell", { name: "models-6 is paused Staging" })).toBeVisible();
      await userEvent.click(canvas.getByRole("button", { name: "Resume key models-6" }));
      await waitFor(() => expect(screen.getByText(/^The staging site of the team Night Owls uses it\./)).toBeVisible());
      await userEvent.keyboard("{Escape}");
      await closed();
      await userEvent.click(canvas.getByRole("button", { name: "Change who owns key code-1" }));
      await userEvent.click(screen.getByRole("combobox", { name: "Person" }));
      await expect(optionsIn(screen)).toEqual(["Nobody", "Ana Ruiz, example-anaFellow, has 2 keys"]);
      await userEvent.keyboard("{Escape}{Escape}");
      await closed();
      // From a person to a team: it says what that does, and what the team uses it for has to be picked.
      await userEvent.click(canvas.getByRole("button", { name: "Change who owns key models-7" }));
      const box = screen.getByRole("combobox", { name: "Person or team" });
      await userEvent.clear(box);
      await userEvent.type(box, "owls{Enter}");
      await expect(screen.getByText(/^What it used before counts for Night Owls from now on, .* Ana Ruiz had it until now\.$/)).toBeVisible();
      await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      await userEvent.click(screen.getByRole("combobox", { name: "What the team uses it for" }));
      await userEvent.click(await screen.findByRole("option", { name: "Production" }));
      await userEvent.click(await screen.findByRole("button", { name: "Save" }));
      await waitFor(() => expect(sentTo(post)).toEqual([["/api/admin/router-keys", { routerId: "7", kind: "MODELS", userId: null, told: [], team: { id: "owls", environment: "PRODUCTION" } }]]));
    } finally {
      post.mockRestore();
    }
  },
};

/** A team without a project keeps its key and gets no new one, and the page says why. */
export const TeamWithoutAProject: Story = {
  render: () => <CodeUseView use={use} canCreate people={[person("ana", "Ana Ruiz", "Fellow", ["1", "7"]), { ...owls({ "6": "STAGING" }), noProject: true }]} now={now} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    const why = "This team has no project, so it can't get a new key.";
    await userEvent.click(canvas.getByRole("button", { name: "Create key" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("combobox", { name: "Person or team" }), "night{Enter}");
    await expect(dialog.getByText(why)).toBeVisible();
    await expect(dialog.queryByRole("combobox", { name: "What the team uses it for" })).toBeNull();
    await expect(dialog.getByRole("button", { name: "Create key" })).toBeDisabled();
    await userEvent.keyboard("{Escape}{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "Change who owns key models-7" }));
    const box = screen.getByRole("combobox", { name: "Person or team" });
    await userEvent.clear(box);
    await userEvent.type(box, "owls{Enter}");
    await expect(screen.getByText(why)).toBeVisible();
    await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  },
};

/** A new key for a team is for the models, whatever was picked. */
export const CreateForATeam: Story = {
  render: () => <CodeUseView use={use} canCreate people={[...people, owls()]} now={now} />,
  play: async ({ canvasElement }) => {
    const post = spyOn(window, "fetch").mockImplementation(async () => new Response(JSON.stringify({ key: "sk-made-up-key-1", linked: true, recorded: true, expires: null }), { status: 201 }));
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Create key" }));
      const dialog = within(await screen.findByRole("dialog"));
      await userEvent.type(dialog.getByRole("combobox", { name: "Person or team" }), "night{Enter}");
      await expect(dialog.queryByRole("checkbox", { name: "Claude Code" })).toBeNull();
      await userEvent.click(dialog.getByRole("checkbox", { name: "Speech" }));
      await userEvent.click(dialog.getByRole("checkbox", { name: "No last day" }));
      await expect(dialog.getByRole("button", { name: "Create key" })).toBeDisabled();
      await userEvent.click(dialog.getByRole("combobox", { name: "What the team uses it for" }));
      await userEvent.click(await screen.findByRole("option", { name: "Staging" }));
      await userEvent.click(await dialog.findByRole("button", { name: "Create key" }));
      await waitFor(() => expect(screen.getByRole("heading", { name: "Staging key for Night Owls" })).toBeVisible());
      await expect(sentTo(post)).toEqual([["/api/admin/router-keys/create", { userId: null, team: { id: "owls", environment: "STAGING" }, models: ["generate"], lastDay: null }]]);
    } finally {
      post.mockRestore();
    }
  },
};

const part = (name: KeyPart["name"], used: number, more: Partial<KeyPart> = {}): KeyPart => ({ name, used, limit: 1.5, unit: "usd", period: "month", ...more });

/** Under each key, what it used of each part it works for. A key for Claude Code alone has that in its own row. */
export const StaffSeesLimits: Story = {
  render: () => (
    <CodeUseView
      use={{
        state: "ok",
        keys: [{ ...key("4", 4.2), limit: 8, parts: [part("code", 4.2, { limit: 8 })] }, { ...key("1", 1.35), limit: 8, parts: [part("code", 1.35, { limit: 8 }), part("safety", 0.004)] }],
        models: [{ id: "6", name: "models-6", parts: [part("claude", 0.75, { limit: 0.8, period: "hour" }), part("generate", 0.31, { limit: null }), part("summarize", 1.5), part("image", 0, { limit: 3 }), part("embed", 0, { limit: 0 }), part("speak", 1200, { limit: 9000, unit: "credits" })] }, { id: "7", name: "models-7" }],
      }}
      people={people}
      now={now}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const partsOf = (name: string) => within(canvas.getByRole("list", { name: `Limits of key ${name}` })).getAllByRole("listitem").map(({ textContent }) => textContent);
    await expect(canvas.queryByRole("list", { name: "Limits of key code-4" })).toBeNull();
    await expect(partsOf("code-1")).toEqual(["Safety checksless than $0.01 of $1.50 a month"]);
    await expect(partsOf("models-6")).toEqual(["Claude models, all together$0.75 of $0.80 an hour Close to the limit", "Text$0.31 used this month, with no limit for the month", "Summaries$1.50 of $1.50 a month Used up", "Speech1,200 credits of 9,000 credits a month"]);
    await userEvent.click(canvas.getByText(/^2 more, not used/));
    await expect(partsOf("models-6 for what it didn't use")).toEqual(["Making images$0.00 of $3.00 a month", "Embeddings$0.00 used this month. Turned off now"]);
    // Never a made-up number.
    await expect(canvas.getByText("The classroom router didn't say what this key used, or its limits.")).toBeVisible();
    await expect(canvas.getByText(/still stop at the hourly limit/)).toBeVisible();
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
    // Without a router that can do both, Claude Code goes off.
    await userEvent.click(within(dialog).getByRole("checkbox", { name: kind }));
  }
  await userEvent.click(within(dialog).getByRole("button", { name: "Create key" }));
  return screen;
}

/** It works on every key, also one that an app may be using. A key that's off for good has no button. */
export const StaffStopsKey: Story = {
  render: () => <CodeUseView use={{ ...use, keys: [key("4", 2), { ...key("2", 6), state: "off" }] }} people={people} now={now} canStop />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(fn(answer({ ok: true }, 200)));
    const canvas = within(canvasElement);
    const screen = within(document.body);
    const sent = (id: string, state: string, note?: string) => expect(send).toHaveBeenLastCalledWith("/api/admin/router-keys/state", expect.objectContaining({ body: JSON.stringify({ routerId: id, state, note }) }));
    const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    try {
      await expect(canvas.getByRole("rowheader", { name: /Key code-2 is turned off/ })).toBeVisible();
      await expect(canvas.queryByRole("button", { name: /key code-2$/ })).toHaveTextContent("Change");
      await userEvent.click(canvas.getByRole("button", { name: "Stop key code-4" }));
      await expect(await screen.findByRole("dialog")).toHaveTextContent("It isn't linked to anyone, so an app may be using it.");
      await expect(send).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Pause" }));
      await screen.findByRole("heading", { name: "Pause key code-4?" });
      await expect(screen.getByRole("textbox", { name: "Why? You can leave this empty" })).toHaveFocus();
      await expect(send).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Pause" }));
      await sent("4", "paused", "");
      await closed();
      await userEvent.click(canvas.getByRole("button", { name: "Stop key code-4" }));
      await userEvent.click(await screen.findByRole("button", { name: "Turn off for good" }));
      await screen.findByRole("heading", { name: "Turn off key code-4 for good?" });
      await expect(screen.getByRole("button", { name: "Turn off for good" })).toBeDisabled();
      await userEvent.type(screen.getByRole("textbox", { name: "Why?" }), "It leaked");
      await userEvent.click(screen.getByRole("button", { name: "Turn off for good" }));
      await sent("4", "off", "It leaked");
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
      await expect(send).toHaveBeenCalledWith("/api/admin/router-keys/create", expect.objectContaining({ body: JSON.stringify({ userId: "di", models: ["code"], lastDay: "2027-05-15" }) }));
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
      await expect(send).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ body: JSON.stringify({ userId: "di", models: ["code"], lastDay: null }) }));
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
      const screen = await createFor(canvasElement, "Text");
      await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(3));
      await expect(screen.getAllByRole("alert").map(({ textContent }) => textContent)).toEqual([expect.stringContaining("It isn't linked to Di Moss"), expect.stringContaining("The audit log isn't complete"), expect.stringContaining("It has no last day")]);
      await expect(send).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ body: JSON.stringify({ userId: "di", models: ["generate"], lastDay: "2027-05-15" }) }));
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

const everyKey: TokenLimit = { name: "prompt", value: 60_000, standard: 60_000, set: false, min: 1000, max: 400_000 };

/** One key can send longer prompts than the others. A key for images alone, or one that's off, has no button. */
export const RaisePromptLimit: Story = {
  render: () => (
    <CodeUseView
      use={{
        state: "ok",
        keys: [{ ...key("1", 2.7), prompt: { limit: 60_000, own: null } }, { ...key("2", 1), state: "off", prompt: { limit: 60_000, own: null } }],
        models: [{ id: "6", name: "models-6", prompt: { limit: 90_000, own: 90_000 } }, { id: "7", name: "models-7" }],
      }}
      people={people}
      now={now}
      prompt={everyKey}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    const send = spyOn(window, "fetch").mockImplementation(async () => new Response('{"ok":true}'));
    try {
      await expect(canvas.getAllByRole("button", { name: /^Prompt limit/ }).map((button) => button.textContent)).toEqual(["Prompt limit of key code-1", "Prompt limit of key models-6"]);
      await expect(canvas.getByRole("cell", { name: "models-6 Own limits Prompts up to 90,000 tokens" })).toBeVisible();
      await userEvent.click(canvas.getByRole("button", { name: "Prompt limit of key code-1" }));
      const box = screen.getByLabelText("Tokens in one prompt");
      await expect(box).toHaveValue("");
      await userEvent.type(box, "60000");
      await expect(box).toHaveAccessibleDescription("Type a whole number over 60,000, up to 400,000.");
      await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      await userEvent.clear(box);
      await userEvent.type(box, "120000{Enter}");
      await expect(send).not.toHaveBeenCalled();
      await userEvent.type(screen.getByRole("textbox", { name: "Why?" }), "Long files");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await expect(send).toHaveBeenLastCalledWith("/api/admin/router-keys/prompt-limit", expect.objectContaining({ method: "PUT", body: JSON.stringify({ routerId: "1", tokens: 120_000, note: "Long files" }) }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      // An empty box takes the key's own limit away.
      await userEvent.click(canvas.getByRole("button", { name: "Prompt limit of key models-6" }));
      await expect(screen.getByLabelText("Tokens in one prompt")).toHaveValue("90000");
      await userEvent.clear(screen.getByLabelText("Tokens in one prompt"));
      await userEvent.type(screen.getByRole("textbox", { name: "Why?" }), "Project is done");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await expect(send).toHaveBeenLastCalledWith("/api/admin/router-keys/prompt-limit", expect.objectContaining({ body: JSON.stringify({ routerId: "6", tokens: null, note: "Project is done" }) }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    } finally {
      send.mockRestore();
    }
  },
};

const tooMuch = { message: "All keys together could spend more than there is, so no key was made.", over: [{ backend: "anthropic:main", name: "Main Anthropic account", kind: "over", keysTotal: 210, limit: 200, withFailover: 200, over: 10 }] };
/** The dialog says it when there's no room for one more key, before they fill in anything. */
export const NoRoomForAKey: Story = {
  render: () => <CodeUseView use={use} people={people} now={now} canCreate checks room={{ CODE: "Main Anthropic account has room for limits of $0.00 a month more." }} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer(tooMuch, 409));
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Create key" }));
      const dialog = within(await screen.findByRole("dialog"));
      await userEvent.type(dialog.getByRole("combobox", { name: "Person" }), "di m{Enter}");
      await expect(await dialog.findByRole("alert")).toHaveTextContent("so that's $10.00 too much");
      await expect(dialog.getByRole("link", { name: "See the backends and their limits" })).toHaveAttribute("href", "/admin/tokens/backends");
      await waitFor(() => expect(dialog.getByText(/has room for limits of \$0.00/)).toBeVisible());
      await expect(dialog.getByRole("button", { name: "Create key" })).toBeDisabled();
      await expect(send).toHaveBeenCalledExactlyOnceWith("/api/admin/router-keys/create?check=1", expect.objectContaining({ body: '{"models":["code"]}' }));
      // The other kind can still fit.
      send.mockImplementation(answer({ ok: true }, 200));
      await userEvent.click(dialog.getByRole("checkbox", { name: "Text" }));
      await waitFor(() => expect(dialog.queryByRole("alert")).toBeNull());
      await expect(await dialog.findByRole("button", { name: "Create key" })).toBeEnabled();
    } finally {
      send.mockRestore();
    }
  },
};

/** A key that was paused counts already, so this is rare. The dialog stays open and says why. */
export const NoRoomToResume: Story = {
  render: () => <CodeUseView use={use} people={people} now={now} canStop />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer(tooMuch, 409));
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Resume key models-6" }));
      await userEvent.click(await screen.findByRole("button", { name: "Resume" }));
      await expect(await screen.findByRole("alert")).toHaveTextContent("Raise the limit of that backend first, or set another limit lower.");
    } finally {
      send.mockRestore();
    }
  },
};

const every = { value: 10, standard: 10, set: false, max: 90, unit: "usd", period: "month" } as const;
/** The list says which keys have limits of their own, and which ones. One with the same amount as every key has no label. */
export const OwnLimitsInTheList: Story = {
  render: () => (
    <CodeUseView
      use={{
        state: "ok",
        keys: [{ ...key("4", 4.2), limit: 25, parts: [part("code", 4.2, { limit: 25, own: true })] }, { ...key("2", 1), parts: [part("code", 1, { limit: 10, own: true })] }],
        models: [{ id: "6", name: "models-6", prompt: { limit: 90_000, own: 90_000 }, parts: [part("image", 0, { limit: 0, own: true }), part("generate", 0.2)] }, { id: "7", name: "models-7", prompt: { limit: 60_000, own: null }, parts: [part("generate", 0.2)] }],
      }}
      people={people}
      now={now}
      limits={[{ name: "code", ...every }, { name: "image", ...every }]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("Own limits").map((label) => label.parentElement?.textContent)).toEqual(["Own limitsClaude Code $25.00 a month", "Own limitsMaking images turned off, prompts up to 90,000 tokens"]);
  },
};

/** One key can have its own limit, beside the one for every key. */
export const OwnLimits: Story = {
  render: () => <CodeUseView use={{ state: "ok", keys: [{ ...key("4", 4.2), limit: 25, parts: [part("code", 4.2, { limit: 25, own: true })] }], models: [] }} people={people} now={now} limits={[{ name: "code", ...every }, { name: "image", ...every }]} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ ok: true }, 200));
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Limits of key code-4" }));
      const dialog = within(await screen.findByRole("dialog", { name: "Limits of key code-4" }));
      // Only what the key works for.
      await expect(dialog.getAllByRole("textbox")).toHaveLength(1);
      const box = dialog.getByRole("textbox", { name: "Claude Code" });
      await expect(box).toHaveValue("25");
      await expect(box).toHaveAccessibleDescription("dollars a month Every key: $10.00 a month");
      await userEvent.clear(box);
      await userEvent.click(dialog.getByRole("button", { name: "Continue" }));
      await expect(await dialog.findByRole("list", { name: "What changes" })).toHaveTextContent("Claude Code: $10.00 a month, like every key");
      await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
      await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Finals are over");
      await userEvent.click(dialog.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(send).toHaveBeenLastCalledWith("/api/admin/router-keys/limits", expect.objectContaining({ method: "PUT", body: '{"routerId":"4","limits":{"code":null},"note":"Finals are over"}' })));
    } finally {
      send.mockRestore();
    }
  },
};

/** The staff of one track only get their own track's keys, so the words don't say it's all of them. */
export const OneTrack: Story = {
  render: () => <CodeUseView use={use} people={people} all={false} now={now} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("These keys together")).toBeVisible();
    await expect(canvas.queryByText("Everyone together")).toBeNull();
  },
};

export const OneTrackWithoutKeys: Story = {
  render: () => <CodeUseView use={{ state: "ok", keys: [], models: [] }} people={[]} all={false} called="your track's keys" now={now} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("None of your track's keys is for Claude Code.")).toBeVisible();
  },
};
