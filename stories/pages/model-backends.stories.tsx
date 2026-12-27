import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { AccountsLink } from "@/app/admin/tokens/accounts-link";
import { BackendsView } from "@/app/admin/tokens/backends/backends-view";
import type { Backend, Backends } from "@/lib/ai/backends";
import type { KeyRow } from "@/lib/ai/router-key-rows";

const meta = { title: "Pages/ModelBackends", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const backend = (id: string, more: Partial<Backend> = {}): Backend => ({ id, name: null, unit: "usd", ready: true, uses: [], limit: null, ownerLimit: null, holds: null, warn: 80, used: 0, runsOut: null, account: null, keysTotal: 0, withFailover: null, checked: false, over: 0, near: false, onlyWithFailover: false, keysWithoutLimit: 0, ...more });
const account = (id: string, more: Partial<Backend> = {}, of: Partial<NonNullable<Backend["account"]>> = {}) => backend(id, { account: { partner: false, keys: [], failover: null, failoverMax: null, failoverReady: false, ...of }, ...more });
const uses = { claude: "anthropic:main", claude_code: "anthropic:main", batch: "anthropic:second" } as const;
const backends: Backends = {
  state: "ok",
  uses,
  backends: [
    account("anthropic:main", { uses: ["claude", "claude_code"], limit: 150, holds: 150, used: 92.4, runsOut: "2027-03-24T12:00:00Z", keysTotal: 170, withFailover: 200, checked: true, onlyWithFailover: true }, { failover: "anthropic:second", failoverMax: 50, failoverReady: true }),
    account("anthropic:second", { name: "Example second account", uses: ["batch"], keysTotal: 15 }),
    account("anthropic:abc", { name: "Example partner", limit: 60, ownerLimit: 40, holds: 40, used: 18.4, keysTotal: 45, withFailover: 40, checked: true, over: 5 }, { partner: true, keys: ["1", "9"] }),
    account("anthropic:gone", { ready: false }),
    backend("workers-ai", { used: 2.93, keysTotal: null }),
    backend("elevenlabs", { unit: "credits", limit: 50_000, holds: 50_000, withFailover: 50_000, used: 1200, keysTotal: 4000, checked: true }),
  ],
};
const keys: KeyRow[] = [{ id: "1", name: "code-1", who: "Ana Ruiz", works: true, code: true }, { id: "2", name: "code-2", who: "Ben Cole", works: true, code: true }, { id: "3", name: "models-3", who: "Cy Park", works: false, code: false }, { id: "4", name: "models-4", who: null, works: true, code: false }];
const pat = { id: "pat", name: "Pat Rivers", handle: "pat@example.com" };
const quinn = { id: "quinn", name: "Quinn Lake", handle: "quinn@example.com" };
const view = { backends, keys, owners: [{ ...pat, backend: "anthropic:abc", active: true }], partners: [pat, quinn], platformKey: "4" };

const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });
const over = { message: "All keys together could spend more than there is, so this can't be done.", over: [{ backend: "anthropic:main", name: "Main Claude account", kind: "over", keysTotal: 220, limit: 150, withFailover: 200, over: 20 }] };
const card = (canvasElement: HTMLElement, name: string) => within(within(canvasElement).getByRole("listitem", { name }));
const bodies = (send: { mock: { calls: unknown[][] } }) => send.mock.calls.map(([url, init]) => [url, JSON.parse(String((init as RequestInit).body))]);

/** Each account with its limits, what's wrong, its keys and its owners. */
export const Staff: Story = {
  render: () => <BackendsView {...view} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Runs out around Mar 24 at this pace")).toBeVisible();
    const partner = card(canvasElement, "Example partner");
    await expect(partner.getByText("An EPL partner pays")).toBeVisible();
    await expect(partner.getByText("This one holds").parentElement).toHaveTextContent("The owner's limit a month$40.00This one holds");
    await expect(partner.getByText(/\$5.00 more than it has/)).toBeVisible();
    await expect(partner.getByText("Ana Ruiz, code-1")).toBeVisible();
    // A key that's gone from the router's list still shows, so staff can take it off.
    await expect(partner.getByText("Key 9")).toBeVisible();
    await expect(partner.getByText("Pat Rivers")).toBeVisible();
    await expect(card(canvasElement, "Main Claude account").queryByText("Owners")).toBeNull();
    await expect(card(canvasElement, "Main Claude account").getByText("It's the usual backend for Claude Code and fellows' app keys.")).toBeVisible();
    await expect(card(canvasElement, "Claude account gone").getByText("Its secret isn't set, so nothing can use it")).toBeVisible();
    await expect(card(canvasElement, "ElevenLabs").getByText("50,000 credits")).toBeVisible();
  },
};

/** A lower limit is saved after a look at what it does, and only what changed is sent. */
export const LowerLimit: Story = {
  render: () => <BackendsView {...view} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ ok: true, warnings: [{ ...over.over[0], kind: "still_over" }] }));
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Main Claude account" }));
      const dialog = within(await screen.findByRole("dialog", { name: "Edit Main Claude account" }));
      await expect(dialog.getByRole("button", { name: "Continue" })).toBeDisabled();
      const limit = dialog.getByRole("textbox", { name: "Limit" });
      await userEvent.clear(limit);
      await userEvent.type(limit, "-1");
      await expect(limit).toBeInvalid();
      await expect(dialog.getByRole("button", { name: "Continue" })).toBeDisabled();
      await userEvent.clear(limit);
      await userEvent.type(limit, "120{Enter}");
      await expect(await dialog.findByRole("alert")).toHaveTextContent("$20.00 more than it has");
      await expect(dialog.getByRole("list", { name: "What changes" })).toHaveTextContent("CTP's limit: $120.00 a month");
      await userEvent.click(dialog.getByRole("button", { name: "Save" }));
      const body = { backend: "anthropic:main", set: { limit: 120 } };
      await waitFor(() => expect(bodies(send)).toEqual([["/api/admin/router-backends?check=1", body], ["/api/admin/router-backends", body]]));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    } finally {
      send.mockRestore();
    }
  },
};

/** When all keys together don't fit, there's nothing to press but Back. */
export const TooMuch: Story = {
  render: () => <BackendsView {...view} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer(over, 409));
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Add key to Example second account" }));
      const dialog = within(await screen.findByRole("dialog"));
      await userEvent.type(dialog.getByRole("combobox", { name: "Key" }), "ben{Enter}");
      await userEvent.click(dialog.getByRole("button", { name: "Continue" }));
      const alert = await dialog.findByRole("alert");
      await expect(alert).toHaveTextContent("Main Claude account: all keys together could use $220.00 a month. It has $200.00, so that's $20.00 too much.");
      await expect(alert).toHaveTextContent("Raise the limit of that account first, or set another limit lower.");
      await expect(dialog.queryByRole("button", { name: "Save" })).toBeNull();
      await userEvent.click(dialog.getByRole("button", { name: "Back" }));
      await expect(dialog.getByRole("combobox", { name: "Key" })).toHaveValue("Ben Cole, code-2");
      await expect(bodies(send)).toEqual([["/api/admin/router-backends?check=1", { routerId: "2", backend: "anthropic:second" }]]);
    } finally {
      send.mockRestore();
    }
  },
};

/** Staff pick the account for each kind of use, and which key is the platform's own. */
export const Uses: Story = {
  render: () => <BackendsView {...view} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ ok: true }));
    const screen = within(document.body);
    const pick = async (name: string, option: string) => {
      await userEvent.click(await screen.findByRole("combobox", { name }));
      await userEvent.click(await screen.findByRole("option", { name: option }));
    };
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Change" }));
      await screen.findByRole("dialog");
      await userEvent.click(screen.getByRole("combobox", { name: "Claude Code" }));
      // A partner's account isn't for everyone, and one without its secret can't be used.
      await expect((await screen.findAllByRole("option")).map(({ textContent }) => textContent)).toEqual(["Main Claude account", "Example second account"]);
      await userEvent.click(screen.getByRole("option", { name: "Example second account" }));
      await pick("The platform's own key", "Example second account");
      await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
      await expect(await screen.findByRole("list", { name: "What changes" })).toHaveTextContent("Claude Code: Example second accountThe platform's own key is models-4, on Example second account");
      await expect(screen.getByText("All keys together fit in every backend that has a limit.")).toBeVisible();
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(bodies(send)[1]).toEqual(["/api/admin/router-backends", { uses: { claude_code: "anthropic:second" }, platform: { routerId: "4", backend: "anthropic:second" } }]));
    } finally {
      send.mockRestore();
    }
  },
};

/** With nothing picked, the platform's key goes with the others. */
export const NothingPicked: Story = {
  render: () => <BackendsView {...view} platformKey={null} owners={[{ ...pat, backend: "anthropic:abc", active: false }]} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Nobody said which key it is/)).toBeVisible();
    await expect(within(canvasElement).getByText(/Their account is suspended/)).toBeVisible();
  },
};

/** Only EPL partners can be picked. */
export const Owners: Story = {
  render: () => <BackendsView {...view} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ ok: true }));
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Add owner of Example partner" }));
      const dialog = within(await screen.findByRole("dialog"));
      await userEvent.click(dialog.getByRole("combobox", { name: "EPL partner" }));
      await expect(screen.getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["Quinn Lake, quinn@example.com"]);
      await userEvent.click(screen.getByRole("option"));
      await userEvent.click(dialog.getByRole("button", { name: "Add owner" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Remove Pat Rivers as an owner of Example partner" }));
      await waitFor(() => expect(bodies(send)).toEqual([["/api/admin/backend-owners", { backend: "anthropic:abc", userId: "quinn", owner: true }], ["/api/admin/backend-owners", { backend: "anthropic:abc", userId: "pat", owner: false }]]));
    } finally {
      send.mockRestore();
    }
  },
};

export const NotSetUp: Story = { render: () => <BackendsView {...view} backends={{ state: "off" }} /> };
export const NoAnswer: Story = { render: () => <BackendsView {...view} backends={{ state: "unavailable" }} /> };

/** On the Tokens page: the way there, and what's wrong. */
export const Link: Story = {
  render: () => <AccountsLink backends={backends} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("listitem")).toHaveLength(2);
    await expect(canvas.getByRole("link", { name: "Open model backends" })).toHaveAttribute("href", "/admin/tokens/backends");
  },
};
