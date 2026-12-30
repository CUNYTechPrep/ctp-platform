import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { NewKey, ShownKey } from "@/app/me/keys/new/new-key";
import { OwnKeysView } from "@/app/me/keys/own-keys-view";
import type { KeyPart, RouterLimit } from "@/lib/ai/limit-names";
import type { OwnKey, OwnKeys } from "@/lib/ai/own-keys";

const meta = { title: "Pages/OwnKeys", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const ROUTER = "https://router.example/v1";

const answer = (body: unknown, status = 200) => fn(async () => Response.json(body, { status }));
const key = (id: string, name: string, more: Partial<OwnKey> = {}): OwnKey => ({ id, name, kind: "CODE", models: ["code"], environment: null, stopped: null, canTurnOff: true, lastDay: "May 15, 2027", use: { requests: 214, tokens: 1_204_500, lastDay: "2027-03-14" }, owner: null, ...more });
const part = (name: KeyPart["name"], used: number, limit: number): KeyPart => ({ name, used, limit, unit: "usd", period: "month" });
const own: OwnKeys = {
  team: null,
  may: ["code", "generate", "summarize"],
  keys: [key("a", "Laptop"), key("b", "Practice project", { kind: "MODELS", models: ["generate", "speak"], use: { requests: 0, tokens: 0, lastDay: null } }), key("c", "Old laptop", { stopped: "is turned off", canTurnOff: false, use: null })],
  limits: [{ names: ["Laptop", "Practice project"], parts: [part("code", 8.4, 10), part("generate", 0.7, 3), part("image", 0, 3)] }],
  whyNot: null,
};
const team: OwnKeys = {
  team: { id: "owls", name: "Night Owls", cohort: "C12, Spring" },
  may: ["generate", "summarize"],
  keys: [key("d", "Vercel", { kind: "MODELS", models: ["generate", "summarize"], environment: "PRODUCTION", lastDay: "No last day", owner: "PARTNER" }), key("e", "Models", { kind: "MODELS", models: null, environment: "STAGING", stopped: "is paused", canTurnOff: false })],
  limits: [{ names: ["Vercel"], parts: [part("generate", 1.4, 3)] }],
  whyNot: "A key here is paused, so there can't be a new one. Ask staff about it.",
};

/** Their own keys share one set of limits, so those are there once. The team's are apart. */
export const Keys: Story = {
  render: () => <OwnKeysView own={own} teams={[team]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first, second] = within(canvas.getByRole("list", { name: "Your keys" })).getAllByRole("listitem");
    await expect(first).toHaveTextContent("LaptopCodingWorks for Coding.Last used Mar 14. In the last 30 days: 214 requests, 1,204,500 tokens. It works until May 15, 2027.");
    await expect(second).toHaveTextContent("Not used in the last 30 days.");
    await expect(canvas.getAllByText(/share one set of limits, so this/)).toHaveLength(1);
    await expect(canvas.getByRole("link", { name: "New key" })).toHaveAttribute("href", "/me/keys/new");
    await expect(canvas.queryByRole("link", { name: "New key for Night Owls" })).toBeNull();
    await expect(canvas.getByText(/A key here is paused/)).toBeVisible();
    const theirs = within(canvas.getByRole("list", { name: "Keys of Night Owls" }));
    await expect(theirs.getByRole("button", { name: "Turn off Vercel" })).toBeEnabled();
    await expect(theirs.queryByRole("button", { name: "Turn off Models" })).toBeNull();
    await userEvent.click(canvas.getByText("1 key that doesn't work anymore"));
    await expect(canvas.getByText("Old laptop")).toBeVisible();
  },
};

/** A fellow has all the limits on the page about AI help, so here it's one line. */
export const LimitsInOneLine: Story = {
  render: () => <OwnKeysView own={own} teams={[{ ...team, limits: [{ names: ["Vercel"], parts: [part("generate", 1.4, 3), part("summarize", 2.7, 3)] }] }]} limitsElsewhere />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "See your limits" }).closest("p")).toHaveTextContent("$8.40 of $10.00 used this month. Close to the limit. See your limits");
    await expect(canvas.getByRole("link", { name: "See the team's limits for Night Owls" })).toHaveAttribute("href", "/me/ai-help#team-limits");
    await expect(canvas.getByText(/^Summaries, |Summar.*used this month/)).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Limits" })).toBeNull();
  },
};

/** They left staff, and the keys they had keep their limits. */
export const LimitsOfTheirOwn: Story = {
  tags: ["!design-system"],
  render: () => <OwnKeysView own={{ ...own, limits: [{ names: ["Laptop"], parts: [part("code", 8.4, 10)] }, { names: ["Practice project"], parts: [part("generate", 0.7, 3)] }] }} teams={[]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Some of yours have limits of their own/)).toBeVisible();
    await expect(canvas.queryByText(/share one set/)).toBeNull();
  },
};

export const NoKeysYet: Story = {
  tags: ["!design-system"],
  render: () => <OwnKeysView own={{ team: null, may: ["code"], keys: [], limits: [], whyNot: null }} teams={[]} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No keys yet.")).toBeVisible();
  },
};

/** Whoever owns a backend may be able to read what's sent, so it says so once, over the keys it's true for. One that doesn't work anymore says nothing. */
export const OnSomeoneElsesBackend: Story = {
  render: () => <OwnKeysView own={{ ...own, keys: [key("a", "Laptop", { owner: "PARTNER" }), key("b", "Desktop"), key("c", "Old laptop", { stopped: "is off", canTurnOff: false, owner: "PARTNER" })] }} teams={[{ ...team, keys: [key("d", "Vercel", { kind: "MODELS", models: ["generate", "summarize"], environment: "PRODUCTION", owner: "STAFF" }), key("e", "Practice site", { kind: "MODELS", models: null, environment: "STAGING", owner: "OTHER" })] }]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const REST = "This platform doesn't show them what you write, but they may be able to read your prompts and the answers through their AI provider.";
    for (const who of ["An EPL partner owns the model backend Laptop uses. They see how much everyone on it uses together.", "Someone on staff owns the model backend Vercel uses.", "Someone other than CTP owns the model backend Practice site uses."]) await expect(canvas.getByText(new RegExp(`^${who.replaceAll(".", "\\.")} ${REST.replaceAll(".", "\\.")}`))).toBeVisible();
    await expect(canvas.getAllByText(/may be able to read your prompts/)).toHaveLength(3);
    for (const link of canvas.getAllByRole("link", { name: "What they can see" })) await expect(link).toHaveAttribute("href", "/docs/token-use#when-someone-else-owns-the-backend");
  },
};

/** Every key is on it, so there's no list of names. */
export const AllOnSomeoneElsesBackend: Story = {
  tags: ["!design-system"],
  render: () => <OwnKeysView own={{ ...own, keys: [key("a", "Laptop", { owner: "PARTNER" }), key("b", "Desktop", { owner: "PARTNER" })] }} teams={[]} />,
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText(/^An EPL partner owns the model backend these keys use\./)).toBeVisible(),
};

/** Two keys with one name: the one on someone else's backend says so itself. */
export const TwoWithOneName: Story = {
  tags: ["!design-system"],
  render: () => <OwnKeysView own={{ ...own, keys: [] }} teams={[{ ...team, keys: [key("d", "Vercel", { kind: "MODELS", owner: "PARTNER" }), key("e", "Vercel", { kind: "MODELS" })] }]} />,
  play: async ({ canvasElement }) => {
    const [theirs, ours] = within(within(canvasElement).getByRole("list", { name: `Keys of ${team.team!.name}` })).getAllByRole("listitem");
    await expect(within(theirs!).getByText("An EPL partner owns the model backend it uses.")).toBeVisible();
    await expect(within(ours!).queryByText(/owns the model backend/)).toBeNull();
  },
};

/** It asks first, and says what stops working. */
export const TurningOneOff: Story = {
  tags: ["!design-system"],
  render: () => <OwnKeysView own={own} teams={[team]} />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ error: "unavailable", message: "The classroom router isn't answering, so the key still works." }, 503));
    const [canvas, screen] = [within(canvasElement), within(document.body)];
    await userEvent.click(canvas.getByRole("button", { name: "Turn off Vercel" }));
    await expect(await screen.findByRole("dialog", { name: "Turn off Vercel?" })).toHaveTextContent("If the site of Night Owls still uses this key, its AI stops working.");
    await userEvent.click(screen.getByRole("button", { name: "Turn it off" }));
    await expect(await screen.findByRole("alert")).toHaveTextContent("the key still works");
    await expect(fetcher).toHaveBeenCalledWith("/api/me/keys/off", expect.objectContaining({ body: JSON.stringify({ id: "d" }) }));
    fetcher.mockImplementation(answer({ ok: true }));
    await userEvent.click(screen.getByRole("button", { name: "Turn it off" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

/** The form, what's wrong with it, and then the key. */
export const MakingOne: Story = {
  render: () => <NewKey may={["code", "generate", "summarize"]} mixes={false} team={null} canShare own={null} lastDay="May 15, 2027" address={ROUTER} />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ error: "conflict", message: "There's no room for one more key right now. Ask staff." }, 409));
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Give the key a name.");
    await expect(fetcher).not.toHaveBeenCalled();
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Laptop");
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("no room for one more key"));
    fetcher.mockImplementation(answer({ key: "sk-made-up-1", name: "Laptop", expires: "2027-05-16T04:00:00.000Z" }, 201));
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await expect(await canvas.findByRole("textbox", { name: "The key" })).toHaveValue("sk-made-up-1");
    await expect(fetcher).toHaveBeenLastCalledWith("/api/me/keys", expect.objectContaining({ body: JSON.stringify({ name: "Laptop", models: ["code"] }) }));
    await expect(canvas.getByText("It works until May 15, 2027.")).toBeVisible();
    // The two settings for OpenCode are filled in already.
    await expect(canvas.getByText(/^export CTP_CODING_URL=/)).toHaveTextContent('export CTP_CODING_KEY="sk-made-up-1"');
    await expect(canvas.getByRole("button", { name: "Copy both lines" })).toBeVisible();
    // The key was in the page's memory only, so it's not in the address or kept in the browser.
    await expect(window.location.href + JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain("sk-made-up");
    await userEvent.click(canvas.getByRole("button", { name: "I've saved it" }));
  },
};

/** One key for some of the models they may use. On a router that can't do both, coding is apart. */
export const PickingModels: Story = {
  render: () => <><NewKey may={["code", "generate", "speak"]} mixes team={null} canShare own={null} lastDay="May 15, 2027" address={ROUTER} /></>,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ error: "conflict", message: "Ask staff." }, 409));
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Laptop");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Speech" }));
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await waitFor(() => expect(fetcher).toHaveBeenLastCalledWith("/api/me/keys", expect.objectContaining({ body: JSON.stringify({ name: "Laptop", models: ["code", "speak"] }) })));
    for (const name of ["Coding", "Speech"]) await userEvent.click(canvas.getByRole("checkbox", { name }));
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("Pick what the key is for."));
  },
};
export const OneKindAtATime: Story = {
  tags: ["!design-system"],
  render: () => <NewKey may={["code", "generate", "speak"]} mixes={false} team={null} canShare own={null} lastDay="May 15, 2027" address={ROUTER} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("checkbox", { name: "Text" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Speech" }));
    await expect(canvas.getByRole("checkbox", { name: "Coding" })).not.toBeChecked();
    await expect(canvas.getByRole("checkbox", { name: "Text" })).toBeChecked();
    await userEvent.click(canvas.getByRole("checkbox", { name: "Coding" }));
    await expect(canvas.getByRole("checkbox", { name: "Text" })).not.toBeChecked();
  },
};

const limit = (name: RouterLimit["name"], value: number | null, more: Partial<RouterLimit> = {}): RouterLimit => ({ name, value, standard: value, set: false, max: 100, unit: "usd", period: "month", ...more });
const everyKey = [limit("code", 5), limit("claude", 0.5, { period: "hour" }), limit("claude_month", null), limit("generate", 1), limit("speak", 6000, { unit: "credits", max: 120_000 })];

/** Staff can give a new key limits of its own. */
export const WithItsOwnLimits: Story = {
  render: () => <NewKey may={["code", "generate", "summarize"]} mixes={false} team={null} canShare own={{ others: true, limits: everyKey }} lastDay="May 15, 2027" address={ROUTER} />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ error: "conflict", message: "Try lower ones." }, 409));
    const [canvas, screen] = [within(canvasElement), within(document.body)];
    await expect(canvas.queryByRole("textbox", { name: "Coding" })).toBeNull();
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Trying things");
    await userEvent.click(canvas.getByRole("combobox", { name: "Its limits" }));
    await userEvent.click(await screen.findByRole("option", { name: "Its own" }));
    // Without an amount it has the limits of every key.
    await userEvent.click(await canvas.findByRole("button", { name: "Make the key" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Try lower ones.");
    await expect(fetcher).toHaveBeenLastCalledWith("/api/me/keys", expect.objectContaining({ body: JSON.stringify({ name: "Trying things", models: ["code"], limits: {} }) }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Coding" }), "20");
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("Say why in a few words."));
    await userEvent.type(canvas.getByRole("textbox", { name: "Why?" }), "For trying the platform");
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await waitFor(() => expect(fetcher).toHaveBeenLastCalledWith("/api/me/keys", expect.objectContaining({ body: JSON.stringify({ name: "Trying things", models: ["code"], limits: { code: 20 }, note: "For trying the platform" }) })));
  },
};

/** A first key has nothing to share with, and not everyone on staff may set amounts. */
export const FirstKeyOfStaff: Story = {
  tags: ["!design-system"],
  render: () => <NewKey may={["code", "generate", "summarize"]} mixes={false} team={null} canShare own={{ others: false, limits: null }} lastDay="May 15, 2027" address={ROUTER} />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ error: "unavailable", message: "Try again." }, 503));
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("combobox", { name: "Its limits" })).toBeNull();
    await expect(canvas.queryByText("Limits of this key")).toBeNull();
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Laptop");
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith("/api/me/keys", expect.objectContaining({ body: JSON.stringify({ name: "Laptop", models: ["code"] }) })));
  },
};

/** While it's being made they stay, because the answer is the only time they see it. */
export const LeavingWhileItsMade: Story = {
  tags: ["!design-system"],
  render: () => (
    <>
      <a href="/me/badges" className="text-link underline underline-offset-4">Badges</a>
      <NewKey may={["code", "generate", "summarize"]} mixes={false} team={null} canShare own={null} lastDay="May 15, 2027" address={ROUTER} />
    </>
  ),
  play: async ({ canvasElement }) => {
    let finish = (_answer: Response) => {};
    spyOn(window, "fetch").mockImplementation(() => new Promise<Response>((resolve) => { finish = resolve; }));
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/me/keys");
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Laptop");
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await expect(await canvas.findByRole("button", { name: "Cancel" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("link", { name: "Badges" }));
    await expect(ask).toHaveBeenCalledWith("Your key is being made, and you only see it here. Leave anyway?");
    finish(Response.json({ key: "sk-made-up-4", name: "Laptop", expires: null }, { status: 201 }));
    await expect(await canvas.findByRole("textbox", { name: "The key" })).toHaveValue("sk-made-up-4");
    await userEvent.click(canvas.getByRole("button", { name: "I've saved it" }));
  },
};

export const ForATeam: Story = {
  render: () => <NewKey may={["generate", "summarize"]} mixes team={{ id: "owls", name: "Night Owls" }} canShare own={null} lastDay={null} address={ROUTER} />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ key: "sk-made-up-2", name: "Vercel", expires: null }, 201));
    const [canvas, screen] = [within(canvasElement), within(document.body)];
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Vercel");
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Pick what the team uses it for.");
    await userEvent.click(canvas.getByRole("combobox", { name: "What the team uses it for" }));
    await userEvent.click(await screen.findByRole("option", { name: "Production" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Make the key" }));
    await expect(await canvas.findByText(/settings of the project of Night Owls/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Copy both lines" })).toBeNull();
    await expect(fetcher).toHaveBeenLastCalledWith("/api/me/keys", expect.objectContaining({ body: JSON.stringify({ name: "Vercel", models: ["generate", "summarize"], team: { id: "owls", environment: "PRODUCTION" } }) }));
    await userEvent.click(canvas.getByRole("button", { name: "I've saved it" }));
  },
};

/** The address comes from the server's settings. Without it there's still a way on. */
export const HowToUseIt: Story = {
  render: () => (
    <div className="grid gap-10">
      <div data-testid="set"><ShownKey made={{ value: "sk-made-up-5", name: "Laptop", expires: null }} team={null} models={["code"]} address={ROUTER} /></div>
      <div data-testid="unset"><ShownKey made={{ value: "sk-made-up-6", name: "Project", expires: null }} team={null} models={["acme/claude-haiku-5-5", "acme/claude-opus-5-6"]} address={null} /></div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [set, unset] = [within(canvas.getByTestId("set")), within(canvas.getByTestId("unset"))];
    await expect(set.getByText(ROUTER)).toBeVisible();
    await expect(set.getByText("code")).toBeVisible();
    await expect(set.getByText(/such as OpenCode\. It doesn't work in Claude Code yet\./)).toBeVisible();
    await expect(unset.getByText("Ask staff for it.")).toBeVisible();
    await expect(unset.getByText("acme/claude-opus-5-6")).toBeVisible();
    await expect(unset.queryByText(/Claude Code/)).toBeNull();
  },
};

/** Until they say that they saved it, leaving asks: a link in the app, and the tab itself. */
export const LeavingWithoutSaving: Story = {
  tags: ["!design-system"],
  render: () => (
    <>
      <a href="/me/badges" className="text-link underline underline-offset-4">Badges</a>
      <ShownKey made={{ value: "sk-made-up-3", name: "Laptop", expires: null }} team={null} models={["code"]} address={ROUTER} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    await expect(canvas.getByRole("textbox", { name: "The key" })).toHaveFocus();
    await userEvent.click(canvas.getByRole("link", { name: "Badges" }));
    await expect(ask).toHaveBeenCalledWith("You won't see this key again. Leave without saving it?");
    await expect(canvas.getByRole("textbox", { name: "The key" })).toBeVisible();
    const closing = () => { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; };
    await expect(closing()).toBe(true);
    await userEvent.click(canvas.getByRole("button", { name: "I've saved it" }));
    await expect(closing()).toBe(false);
  },
};
