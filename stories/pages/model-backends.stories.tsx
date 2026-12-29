import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { AccountsLink } from "@/app/admin/tokens/accounts-link";
import { BackendsView } from "@/app/admin/tokens/backends/backends-view";
import type { Backend, Backends, OwnerPerson } from "@/lib/ai/backends";
import type { KeyRow } from "@/lib/ai/router-key-rows";

const meta = { title: "Pages/ModelBackends", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const backend = (id: string, more: Partial<Backend> = {}): Backend => ({ id, name: null, unit: "usd", ready: true, uses: [], limit: null, ownerLimit: null, holds: null, warn: 80, used: 0, runsOut: null, account: null, keysTotal: 0, withFailover: null, checked: false, over: 0, near: false, onlyWithFailover: false, keysWithoutLimit: 0, ...more });
const account = (id: string, more: Partial<Backend> = {}, of: Partial<NonNullable<Backend["account"]>> = {}) => backend(id, { account: { partner: false, keys: [], failover: null, failoverMax: null, failoverReady: false, failoverAllowed: null, failoverUsed: null, ...of }, ...more });
const uses = { claude: "anthropic:main", claude_code: "anthropic:main", batch: "anthropic:second" } as const;
const backends: Backends = {
  state: "ok",
  uses,
  backends: [
    account("anthropic:main", { uses: ["claude", "claude_code"], limit: 150, holds: 150, used: 92.4, runsOut: "2027-03-24T12:00:00Z", keysTotal: 170, withFailover: 200, checked: true, onlyWithFailover: true }, { failover: "anthropic:second", failoverMax: 50, failoverReady: true }),
    account("anthropic:second", { name: "Example second account", uses: ["batch"], keysTotal: 15 }),
    account("anthropic:abc", { name: "Example partner", limit: 60, ownerLimit: 40, holds: 40, used: 18.4, keysTotal: 45, withFailover: 40, checked: true, over: 5 }, { partner: true, keys: ["1", "9"] }),
    account("anthropic:lab", { name: "Example staff backend", limit: 25, holds: 25, used: 4.1, keysTotal: 15, withFailover: 25, checked: true }, { partner: true, keys: ["2"] }),
    account("anthropic:left", { name: "Example without an owner", limit: 10, holds: 10, withFailover: 10, checked: true }, { partner: true, keys: ["3"] }),
    account("anthropic:gone", { ready: false }),
    backend("workers-ai", { used: 2.93, keysTotal: null }),
    backend("elevenlabs", { unit: "credits", limit: 50_000, holds: 50_000, withFailover: 50_000, used: 1200, keysTotal: 4000, checked: true }),
  ],
};
const keys: KeyRow[] = [{ id: "1", name: "code-1", who: "Ana Ruiz", works: true, code: true }, { id: "2", name: "code-2", who: "Ben Cole", works: true, code: true }, { id: "3", name: "models-3", who: "Cy Park", works: false, code: false }, { id: "4", name: "models-4", who: null, works: true, code: false }];
const pat: OwnerPerson = { id: "pat", name: "Pat Rivers", handle: "pat@example.com", kind: "PARTNER" };
const quinn: OwnerPerson = { id: "quinn", name: "Quinn Lake", handle: "quinn@example.com", kind: "PARTNER" };
const sam: OwnerPerson = { id: "sam", name: "Sam Ortiz", handle: "sam@example.com", kind: "STAFF" };
const view = { backends, keys, owners: [{ ...pat, backend: "anthropic:abc", active: true }, { ...sam, backend: "anthropic:lab", active: true }], people: [sam, pat, quinn], actor: { id: "carlos", admin: true }, platformKey: "4" };

const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });
const over = { message: "All keys together could spend more than there is, so this can't be done.", over: [{ backend: "anthropic:main", name: "Main Anthropic account", kind: "over", keysTotal: 220, limit: 150, withFailover: 200, over: 20 }] };
const card = (canvasElement: HTMLElement, name: string) => within(within(canvasElement).getByRole("listitem", { name }));
const bodies = (send: { mock: { calls: unknown[][] } }) => send.mock.calls.map(([url, init]) => [url, JSON.parse(String((init as RequestInit).body))]);

/** Each account with its owner, its limits, what's wrong and its keys. */
export const Staff: Story = {
  render: () => <BackendsView {...view} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Runs out around Mar 24 at this pace")).toBeVisible();
    const partner = card(canvasElement, "Example partner");
    await expect(partner.getByText("Pat Rivers, EPL partner")).toBeVisible();
    await expect(partner.getByText("This one holds").parentElement).toHaveTextContent("The owner's limit a month$40.00This one holds");
    await expect(partner.getByText(/\$5.00 more than it has/)).toBeVisible();
    await expect(partner.getByText("Ana Ruiz, code-1")).toBeVisible();
    // A key that's gone from the router's list still shows, so staff can take it off.
    await expect(partner.getByText("Key 9")).toBeVisible();
    await expect(card(canvasElement, "Main Anthropic account").getByText("CTP")).toBeVisible();
    // An Admin adds keys to a staff member's backend, and gives it another owner.
    const staff = card(canvasElement, "Example staff backend");
    await expect(staff.getByText("Admins can only add keys")).toBeVisible();
    await expect(staff.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["Change owner of Example staff backend", "Add key to Example staff backend"]);
    const left = card(canvasElement, "Example without an owner");
    await expect(left.getByText(/It needs an owner/)).toBeVisible();
    await expect(left.queryByRole("button", { name: /^(Edit|Add key)/ })).toBeNull();
    await expect(card(canvasElement, "Workers AI").queryByRole("button", { name: /^Change owner/ })).toBeNull();
    await expect(card(canvasElement, "Main Anthropic account").getByText("It's the usual backend for Claude Code and fellows' app keys. 1 working key has no backend of its own, so it goes by the usual ones.")).toBeVisible();
    await expect(card(canvasElement, "Anthropic account gone").getByText("Its secret isn't set, so nothing can use it")).toBeVisible();
    await expect(card(canvasElement, "ElevenLabs").getByText("50,000 credits")).toBeVisible();
  },
};

/** No key was given to the backend, but the ones without their own use it. The card says so, and why the total is high. */
export const HourlyLimitsOnly: Story = {
  render: () => <BackendsView {...view} backends={{ ...backends, backends: [account("anthropic:main", { uses: ["claude", "claude_code", "batch"], used: 3.2, keysTotal: 310, keysWithoutLimit: 2 })] }} keys={keys.map((key) => ({ ...key, works: key.id !== "3" }))} />,
  play: async ({ canvasElement }) => {
    const main = card(canvasElement, "Main Anthropic account");
    await expect(main.getByText("What all keys could use").parentElement).toHaveTextContent("What all keys could use$310.00 a monthIf every key used all of its limits.");
    await expect(main.getByText("2 keys have no Claude limit for a month, so their limit for an hour counts for every hour of the month. That makes the total high.")).toBeVisible();
    await expect(main.getByText(/3 working keys have no backend of their own, so they go by the usual ones\.$/)).toBeVisible();
    await expect(main.getByText("No key was given to it.")).toBeVisible();
  },
};

/** A lower limit is saved after a look at what it does, and only what changed is sent. */
export const LowerLimit: Story = {
  render: () => <BackendsView {...view} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ ok: true, warnings: [{ ...over.over[0], kind: "still_over" }] }));
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Main Anthropic account" }));
      const dialog = within(await screen.findByRole("dialog", { name: "Edit Main Anthropic account" }));
      await expect(dialog.getByRole("button", { name: "Continue" })).toBeDisabled();
      const limit = dialog.getByRole("textbox", { name: "Limit" });
      await userEvent.clear(limit);
      await userEvent.type(limit, "-1");
      await expect(limit).toBeInvalid();
      await expect(dialog.getByRole("button", { name: "Continue" })).toBeDisabled();
      await userEvent.clear(limit);
      await userEvent.type(limit, "120{Enter}");
      await expect(await dialog.findByRole("alert")).toHaveTextContent("$20.00 more than it has");
      await expect(dialog.getByRole("list", { name: "What changes" })).toHaveTextContent("Limit: $120.00 a month");
      await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
      await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Less money in spring");
      await userEvent.click(dialog.getByRole("button", { name: "Save" }));
      const body = { backend: "anthropic:main", set: { limit: 120 } };
      await waitFor(() => expect(bodies(send)).toEqual([["/api/admin/router-backends?check=1", body], ["/api/admin/router-backends", { ...body, note: "Less money in spring" }]]));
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
      await expect(alert).toHaveTextContent("Main Anthropic account: all keys together could use $220.00 a month. It has $200.00, so that's $20.00 too much.");
      await expect(alert).toHaveTextContent("Raise the limit of that backend first, or set another limit lower.");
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
      await expect((await screen.findAllByRole("option")).map(({ textContent }) => textContent)).toEqual(["Main Anthropic account", "Example second account"]);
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
    // A suspended account doesn't count as the owner.
    await expect(card(canvasElement, "Example partner").getByText("Needs an owner")).toBeVisible();
  },
};

/** The new owner is picked from one list, and what changes is there before it's saved. */
export const ChangeTheOwner: Story = {
  render: () => <BackendsView {...view} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ ok: true, stops: ["Ana Ruiz"] }));
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Change owner of Example partner" }));
      const dialog = within(await screen.findByRole("dialog"));
      await userEvent.click(dialog.getByRole("combobox", { name: "New owner" }));
      await expect(screen.getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["CTP", "Sam Ortiz, CTP staff, sam@example.com", "Quinn Lake, EPL partner, quinn@example.com"]);
      await userEvent.click(screen.getByRole("option", { name: /Quinn/ }));
      await userEvent.click(dialog.getByRole("button", { name: "Continue" }));
      const list = await dialog.findByRole("list", { name: "What changes" });
      await expect(list).toHaveTextContent("Owner: Quinn Lake, EPL partner. Before: Pat Rivers, EPL partner");
      await expect(list).toHaveTextContent("Pat Rivers can't see it or set a limit for it anymore");
      await expect(list).toHaveTextContent("The owner's limit of $40.00 a month goes away");
      await expect(list).toHaveTextContent("so their keys go back to the usual backends: Ana Ruiz");
      await expect(list).toHaveTextContent("1 key goes on using it");
      await userEvent.click(dialog.getByRole("button", { name: "Save" }));
      const body = { backend: "anthropic:abc", owner: { kind: "PARTNER", userId: "quinn" }, seen: "PARTNER pat" };
      await waitFor(() => expect(bodies(send)).toEqual([["/api/admin/backend-owners?check=1", body], ["/api/admin/backend-owners", body]]));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    } finally {
      send.mockRestore();
    }
  },
};

/** Without an owner there's only a new one, or turning it off. */
export const NeedsAnOwner: Story = {
  render: () => <BackendsView {...view} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ ok: true }));
    const screen = within(document.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: /^Turn it off/ }));
      await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Continue" }));
      await userEvent.click(await screen.findByRole("button", { name: "Save" }));
      await waitFor(() => expect(bodies(send)[1]).toEqual(["/api/admin/router-backends", { backend: "anthropic:left", set: { limit: 0 } }]));
    } finally {
      send.mockRestore();
    }
  },
};

const lent = (of: Partial<NonNullable<Backend["account"]>>): Backends => ({ ...backends, backends: backends.backends.map((one) => (one.id === "anthropic:lab" ? { ...one, account: { ...one.account!, failoverAllowed: false, failoverUsed: 0, ...of } } : one)) });
const on = { failoverAllowed: true, failover: "anthropic:main", failoverMax: 50, failoverUsed: 3.2 };

/** An Admin lets a staff member's backend go on with one of CTP's. It takes a maximum, because CTP pays. */
export const LetStaffGoOn: Story = {
  render: () => <BackendsView {...view} backends={lent({})} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ ok: true }));
    const screen = within(document.body);
    try {
      await expect(card(canvasElement, "Example staff backend").getByText("When it's full", { selector: "dt" }).parentElement).toHaveTextContent("It stops");
      await userEvent.click(within(canvasElement).getByRole("button", { name: "When it's full for Example staff backend" }));
      const dialog = within(await screen.findByRole("dialog"));
      await userEvent.click(dialog.getByRole("combobox", { name: "When it's full" }));
      await expect((await screen.findAllByRole("option")).map(({ textContent }) => textContent)).toEqual(["It stops", "Go on with Main Anthropic account", "Go on with Example second account"]);
      await userEvent.click(screen.getByRole("option", { name: "Go on with Main Anthropic account" }));
      const most = await screen.findByRole("textbox", { name: "The most CTP pays" });
      await expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
      await userEvent.type(most, "50");
      await userEvent.click(screen.getByRole("button", { name: "Continue" }));
      await expect(await screen.findByRole("list", { name: "What changes" })).toHaveTextContent("CTP pays for that, up to $50.00 a month");
      await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      await userEvent.type(screen.getByRole("textbox", { name: "Why?" }), "Agreed for spring");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      const body = { backend: "anthropic:lab", set: { failover: "anthropic:main", failoverMax: 50 }, seen: "STAFF sam" };
      await waitFor(() => expect(bodies(send)).toEqual([["/api/admin/staff-failover?check=1", body], ["/api/admin/staff-failover", { ...body, note: "Agreed for spring" }]]));
    } finally {
      send.mockRestore();
    }
  },
};

/** The owner sees it and can't change it. They don't see which of CTP's it is. */
export const OwnerSeesIt: Story = {
  render: () => {
    const all = lent(on);
    return <BackendsView {...view} backends={all.state === "ok" ? { ...all, backends: all.backends.filter(({ id }) => id === "anthropic:lab") } : all} actor={{ id: "sam", admin: false }} />;
  },
  play: async ({ canvasElement }) => {
    const own = card(canvasElement, "Example staff backend");
    await expect(own.getByText("Goes on with one of CTP's").parentElement).toHaveTextContent("CTP pays for that, up to $50.00 a month. $3.20 so far.");
    await expect(own.queryByRole("button", { name: /^When it's full/ })).toBeNull();
  },
};

/** An older classroom router can't do it, so there's nothing to press. */
export const NotAvailableYet: Story = {
  render: () => <BackendsView {...view} />,
  play: async ({ canvasElement }) => {
    const own = card(canvasElement, "Example staff backend");
    await expect(own.getByText("Going on with CTP's isn't available yet")).toBeVisible();
    await expect(own.queryByRole("button", { name: /^When it's full/ })).toBeNull();
  },
};

/** From before there was one owner. All of them stay until staff pick one. */
export const SeveralOwners: Story = {
  render: () => <BackendsView {...view} owners={[...view.owners, { ...quinn, backend: "anthropic:abc", active: true }]} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/A backend has one owner now, and Example partner has more/)).toBeVisible();
    await expect(card(canvasElement, "Example partner").getByText("Pat Rivers and Quinn Lake")).toBeVisible();
  },
};

/** Someone on staff who isn't an Admin sees the one they own, and nothing about the others. */
export const YourOwn: Story = {
  render: () => <BackendsView {...view} actor={{ id: "sam", admin: false }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 3 }).map(({ textContent }) => textContent)).toEqual(["Example staff backend"]);
    await expect(canvas.queryByText("What uses which backend")).toBeNull();
    for (const name of ["Edit Example staff backend", "Add key to Example staff backend", "Change owner of Example staff backend"]) await expect(canvas.getByRole("button", { name })).toBeEnabled();
  },
};

export const NotSetUp: Story = { render: () => <BackendsView {...view} backends={{ state: "off" }} /> };
export const NoAnswer: Story = { render: () => <BackendsView {...view} backends={{ state: "unavailable" }} /> };

/** On the AI overview: the way there, and what's wrong. */
export const Link: Story = {
  render: () => <AccountsLink backends={backends} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("listitem")).toHaveLength(2);
    await expect(canvas.getByRole("link", { name: "Open model backends" })).toHaveAttribute("href", "/admin/tokens/backends");
  },
};
