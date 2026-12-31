import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { BackendTrouble } from "@/components/ctp/backend-trouble";
import { PartnerBackendsView } from "@/app/admin/tokens/partners/partner-backends-view";
import { NewPartnerKey } from "@/app/me/keys/new/new-partner-key";
import { OwnKeysView } from "@/app/me/keys/own-keys-view";
import { BackendView, ModelsView, NewBackendView } from "@/app/partner/models/models-view";
import type { FellowBackend } from "@/lib/ai/brought-keys";
import { FOR_FELLOW, FOR_OWNER } from "@/lib/ai/brought-trouble";
import type { OwnKey } from "@/lib/ai/own-keys";
import type { StaffBackend } from "@/lib/ai/partner-backends-staff";
import type { PartnerBackend } from "@/lib/ai/partner-models";

const meta = { title: "Pages/PartnerModels", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const canOffer = ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6", ...Array.from({ length: 30 }, (_, at) => `sample-maker/model-${at + 1}`)];
const backend: PartnerBackend = {
  short: "acme", name: "Example partner", status: "ready", format: "anthropic", address: "https://api.anthropic.com", host: "api.anthropic.com", extras: { headers: [], query: [] }, last4: "x7Qa", canOffer,
  models: [{ name: "claude-haiku-5-5", model: "claude-haiku-5-5", limit: 20_000_000 }],
  limit: 100_000_000, ownerLimit: 50_000_000, keyLimit: 5_000_000, ownerKeyLimit: null, over: false, used: 9_412_345, fellows: [{ name: "Ana Ruiz", since: "2027-03-02" }], teams: [{ name: "Night Owls", since: "2027-03-04" }],
};
const ok = (backends: PartnerBackend[], ready = true) => ({ state: "ok" as const, ready, backends });
const answer = (body: unknown, status = 200) => async () => Response.json(body, { status });
const bodyOf = (call: Parameters<typeof fetch> | undefined) => JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;

/** Every key that a partner connected. */
export const TheirKeys: Story = {
  render: () => <ModelsView over={null} page={ok([backend, { ...backend, short: "acme-lab", name: "Lab", status: "needs_approval", host: "llm.example.com", models: [], used: 0 }])} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first, second] = within(canvas.getByRole("list", { name: "Your AI keys" })).getAllByRole("listitem");
    await expect(first).toHaveTextContent("Example partnerapi.anthropic.com, key ending in x7Qa");
    await expect(second).toHaveTextContent("Waiting for CTP");
    await expect(canvas.getByRole("link", { name: "Example partner" })).toHaveAttribute("href", "/partner/models/acme");
    await expect(canvas.getByRole("link", { name: "Connect an AI key" })).toHaveAttribute("href", "/partner/models/new");
  },
};

/** The router can't do it yet, so there's no form to type a key in. */
export const NotConnected: Story = {
  render: () => <NewBackendView over={null} page={{ state: "off" }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Not connected yet" })).toBeVisible();
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Connect an AI key" })).toBeNull();
  },
};
export const NoKeysYet: Story = { tags: ["!design-system"], render: () => <ModelsView over={null} page={ok([])} />, play: async ({ canvasElement }) => void (await expect(within(canvasElement).getByRole("heading", { name: "No keys yet" })).toBeVisible()) };

/** The key goes to the router alone. The platform only gets the names. */
export const ConnectingAKey: Story = {
  render: () => <NewBackendView over={null} page={ok([])} />,
  play: async ({ canvasElement }) => {
    const ticket = `bt_${"0".repeat(64)}`;
    const upload = "https://router.example/brought-key";
    const fetcher = spyOn(window, "fetch").mockImplementation(async (url) => (String(url) === upload ? Response.json({ error: { message: "The provider doesn't take this key." } }, { status: 422 }) : Response.json({ ticket, upload }, { status: 201 })));
    const canvas = within(canvasElement);
    const save = canvas.getByRole("button", { name: "Check and connect" });
    await userEvent.click(save);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Give it a name.");
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Example partner");
    await userEvent.type(canvas.getByRole("textbox", { name: "Short name" }), "acme");
    const key = canvas.getByLabelText("API key");
    await expect(key).toHaveAttribute("type", "password");
    await expect(key).not.toHaveAttribute("name");
    await userEvent.type(key, "made-up-key-x7Qa");
    await expect(fetcher).not.toHaveBeenCalled();
    await userEvent.click(save);
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("The provider doesn't take this key."));
    const [ours, theirs] = fetcher.mock.calls;
    await expect(ours![0]).toBe("/api/partner/backends/key");
    await expect(bodyOf(ours)).toEqual({ action: "create", short: "acme", name: "Example partner" });
    await expect(theirs![0]).toBe(upload);
    await expect(theirs![1]).toMatchObject({ credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
    await expect(bodyOf(theirs)).toEqual({ format: "anthropic", address: "https://api.anthropic.com", key: "made-up-key-x7Qa" });
    fetcher.mockImplementation(async (url) => (String(url) === upload ? Response.json({ last4: "x7Qa" }, { status: 201 }) : Response.json({ ticket, upload }, { status: 201 })));
    await userEvent.click(save);
    await waitFor(() => expect(key).toHaveValue(""));
    await expect(window.location.href + JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain("made-up-key");
  },
};

/** An address of their own, with a second credential. */
export const AnotherAddress: Story = {
  render: () => <NewBackendView over={null} page={ok([])} />,
  play: async ({ canvasElement }) => {
    const upload = "https://router.example/brought-key";
    const fetcher = spyOn(window, "fetch").mockImplementation(async (url) => (String(url) === upload ? Response.json({ error: { message: "No answer." } }, { status: 422 }) : Response.json({ ticket: "t", upload }, { status: 201 })));
    const canvas = within(canvasElement);
    const page = within(document.body);
    await userEvent.click(canvas.getByRole("combobox", { name: "Provider" }));
    await userEvent.click(await page.findByRole("option", { name: "Another one" }));
    // The rest of the page is hidden until the list is closed.
    await userEvent.type(await canvas.findByRole("textbox", { name: "Name" }), "Lab");
    await userEvent.type(canvas.getByRole("textbox", { name: "Short name" }), "lab");
    await userEvent.type(canvas.getByRole("textbox", { name: "Address" }), "https://llm.example.com/v1");
    await userEvent.type(canvas.getByLabelText("API key"), "made-up-key-x7Qa");
    await userEvent.click(canvas.getByText("If it needs more than a key"));
    await userEvent.type(canvas.getByRole("textbox", { name: "A chat model to try" }), "sample-small");
    await userEvent.click(canvas.getByRole("button", { name: "Add a header" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Name of header 1" }), "x-team");
    await userEvent.click(canvas.getByRole("button", { name: "Check and connect" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Fill in both boxes");
    await userEvent.type(canvas.getByLabelText("Value of header 1"), "made-up-team");
    await userEvent.click(canvas.getByRole("button", { name: "Check and connect" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await expect(bodyOf(fetcher.mock.calls[1])).toEqual({ format: "openai", address: "https://llm.example.com/v1", key: "made-up-key-x7Qa", headers: { "x-team": "made-up-team" }, test_model: "sample-small" });
  },
};

/** What the endpoint has, with a search, and what fellows can use. */
export const PickingModels: Story = {
  render: () => <BackendView over={null} backend={backend} ready months={[{ month: "2027-02", state: "ok", tokensIn: 1_200, tokensOut: 34 }]} />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ ok: true }));
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Used this month").parentElement).toHaveTextContent("9,412,345 tokens");
    await expect(canvas.getByRole("region", { name: "Past usage" })).toHaveTextContent("February 20271,200 tokens in, 34 out");
    const region = within(canvas.getByRole("region", { name: "Models" }));
    await expect(region.getByRole("status")).toHaveTextContent("33 models");
    await expect(region.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(region.getByRole("searchbox"), "opus");
    await expect(region.getByRole("status")).toHaveTextContent("1 of 33 models");
    await userEvent.click(region.getByRole("checkbox", { name: "claude-opus-5-6" }));
    await userEvent.type(region.getByRole("textbox", { name: "Add one by name" }), "sample-maker/not-listed{Enter}");
    const picked = within(region.getByRole("list", { name: "What fellows can use" }));
    await expect(picked.getAllByRole("listitem")).toHaveLength(3);
    const limit = picked.getByRole("textbox", { name: "Tokens a month for not-listed" });
    await userEvent.type(limit, "a lot");
    await userEvent.click(region.getByRole("button", { name: "Save" }));
    await expect(region.getByRole("alert")).toHaveTextContent("whole number of tokens");
    await userEvent.clear(limit);
    await userEvent.type(limit, "3,000,000");
    await userEvent.click(picked.getByRole("button", { name: "Remove claude-haiku-5-5" }));
    await userEvent.click(region.getByRole("button", { name: "Save" }));
    // Fellows use that one, so it asks first.
    const dialog = await screen.findByRole("dialog", { name: "Take this model away?" });
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(within(dialog).getByRole("list", { name: "Models you take away" })).toHaveTextContent(/^acme\/claude-haiku-5-5$/);
    await userEvent.click(within(dialog).getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(fetcher).not.toHaveBeenCalled();
    await expect(region.getByRole("button", { name: "Save" })).toHaveFocus();
    await userEvent.click(region.getByRole("button", { name: "Save" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Take away and save" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(bodyOf(fetcher.mock.calls[0])).toEqual({ short: "acme", offers: [{ model: "claude-opus-5-6", name: "claude-opus-5-6", limit: null }, { model: "sample-maker/not-listed", name: "not-listed", limit: 3_000_000 }] });
  },
};

/** Nothing is taken away, so it saves without a question. */
export const OfferingOneMore: Story = {
  tags: ["!design-system"],
  render: () => <BackendView over={null} backend={backend} ready />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ ok: true }));
    const region = within(within(canvasElement).getByRole("region", { name: "Models" }));
    await userEvent.click(region.getByRole("checkbox", { name: "claude-opus-5-6" }));
    await userEvent.click(region.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    await expect(screen.queryByRole("dialog")).toBeNull();
  },
};

/** Before they save, they read that fellows can lose it for a while. */
export const AnotherKeyAsksAgain: Story = {
  render: () => <BackendView over={null} backend={{ ...backend, format: "openai", address: "https://llm.example.com/v1", host: "llm.example.com", extras: { headers: ["x-team"], query: [] } }} ready />,
  play: async ({ canvasElement }) => {
    const upload = "https://router.example/brought-key";
    const fetcher = spyOn(window, "fetch").mockImplementation(async (url) => (String(url) === upload ? Response.json({ error: { message: "ROUTER_HOSTS is missing" } }, { status: 503 }) : Response.json({ ticket: "t", upload }, { status: 201 })));
    const part = within(within(canvasElement).getByRole("region", { name: "Put in another key" }));
    const save = part.getByRole("button", { name: "Check and use this key" });
    // The names are there already, and only the values are missing.
    await expect(part.getByRole("textbox", { name: "Name of header 1" })).toHaveValue("x-team");
    await expect(part.getByRole("status")).toHaveTextContent("Type the same extra values as before.");
    await userEvent.type(part.getByLabelText("API key"), "too-short");
    await userEvent.click(save);
    await expect(part.getByRole("alert")).toHaveTextContent("at least 16 characters");
    await userEvent.type(part.getByLabelText("API key"), "-made-up-key-x7Qa");
    const address = part.getByRole("textbox", { name: "Address" });
    await userEvent.type(address, "/");
    await expect(part.getByRole("status")).toHaveTextContent("Type the same extra values as before.");
    await userEvent.clear(address);
    await userEvent.type(address, "https://name:word@llm.example.com/v1");
    await userEvent.click(save);
    await expect(part.getByRole("alert")).toHaveTextContent("Leave a user name or a password out");
    await userEvent.clear(address);
    await userEvent.type(address, "https://llm.example.com/v1/other");
    await expect(part.getByRole("status")).toHaveTextContent("Fellows can't use these models from when you save until then.");
    await userEvent.click(save);
    await expect(part.getByRole("alert")).toHaveTextContent("Fill in both boxes");
    await userEvent.type(part.getByLabelText("Value of header 1"), "made-up-team");
    await expect(fetcher).not.toHaveBeenCalled();
    await userEvent.click(save);
    // The name of a setting means nothing to a partner.
    await waitFor(() => expect(part.getByRole("alert")).toHaveTextContent("can't take keys right now, so nothing changed"));
  },
};

/** Who has a key, without what they use, and the limits. */
export const OneBackend: Story = {
  render: () => <BackendView over={null} backend={{ ...backend, over: true }} ready />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ error: "unavailable", message: "The classroom router isn't answering, so nothing changed. Try again in a minute." }, 503));
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("list", { name: "Fellows with a key" })).toHaveTextContent("Ana Ruiz, since Mar 2, 2027");
    await expect(canvas.getByRole("list", { name: "Teams with a key" })).toHaveTextContent("Night Owls (team), since Mar 4, 2027");
    const limits = within(canvas.getByRole("region", { name: "Limits" }));
    await userEvent.type(limits.getByRole("textbox", { name: "Each key, on each model" }), "2,000,000");
    await userEvent.click(limits.getByRole("button", { name: "Save limits" }));
    await expect(await limits.findByRole("alert")).toHaveTextContent("nothing changed");
    await expect(bodyOf(fetcher.mock.calls[0])).toEqual({ short: "acme", limits: { all: 50_000_000, key: 2_000_000 } });
    await userEvent.click(canvas.getByRole("button", { name: "Delete Example partner" }));
    const dialog = within(document.body).getByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(dialog).toHaveTextContent("turn it off at your provider too");
  },
};

const staff: StaffBackend = { short: "acme", name: "Example partner", ownerKind: "partner", owner: "Pat Example", ownerLeft: false, waits: false, status: "ready", format: "anthropic", address: "https://api.anthropic.com", host: "api.anthropic.com", extras: { headers: [], query: [] }, setup: "a1", last4: "x7Qa", limit: null, ownerLimit: 50_000_000, keyLimit: 5_000_000, ownerKeyLimit: null, used: 9_400_000, over: false, keys: 3, models: [{ name: "claude-haiku-5-5", model: "claude-haiku-5-5", limit: null, keys: 3 }] };

/** What Admins see. The one that waits comes first. */
export const ForAdmins: Story = {
  render: () => <PartnerBackendsView page={{ state: "ok", ready: true, lost: 1, troubles: [], backends: [staff, { ...staff, short: "lab", name: "Lab", status: "needs_approval", address: "https://llm.example.com/v1", host: "llm.example.com", extras: { headers: ["none", "x-team"], query: [] }, setup: "b2", keys: 0, models: [] }] }} />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ ok: true }));
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(["Lab", "Example partner"]);
    await expect(canvas.getByRole("group", { name: "Keys to turn off" })).toHaveTextContent("One key should be off.");
    await userEvent.click(canvas.getByRole("button", { name: "Approve Lab" }));
    const dialog = within(document.body).getByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    // Everything that decides where the prompts go, by name.
    for (const text of ["https://llm.example.com/v1", "No extra values in the address."]) await expect(dialog).toHaveTextContent(text);
    // Each name apart, so a header that's called "none" doesn't read like there are none.
    await expect(within(dialog).getAllByRole("listitem").map((name) => name.textContent)).toEqual(["none", "x-team"]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalled());
    await expect(bodyOf(fetcher.mock.calls[0])).toEqual({ do: "approve", short: "lab", host: "llm.example.com", setup: "b2" });
  },
};
/** A router that says nothing about what goes along, so there's nothing to look at yet. */
export const NothingToApproveYet: Story = {
  tags: ["!design-system"],
  render: () => <PartnerBackendsView page={{ state: "ok", ready: false, lost: 0, troubles: [], backends: [{ ...staff, status: "needs_approval", address: "https://llm.example.com/v1", host: "llm.example.com", setup: null }] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/you can't approve it yet/)).toBeVisible();
    await expect(canvas.getByText(/can't take new keys right now/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Approve Example partner" })).toBeNull();
    await expect(canvas.queryByText(/Extra headers/)).toBeNull();
  },
};
/** An address that nobody should approve isn't shown either. */
export const AnAddressToChange: Story = {
  tags: ["!design-system"],
  render: () => <PartnerBackendsView page={{ state: "ok", ready: true, lost: 0, troubles: [], backends: [{ ...staff, status: "needs_approval", address: null, host: "llm.example.com", setup: null }] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^This address can't be approved/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Approve Example partner" })).toBeNull();
  },
};
/** One that CTP turned off, a new one that waits for limits, and one that wasn't deleted all the way. */
export const OffAndWaiting: Story = {
  tags: ["!design-system"],
  render: () => <PartnerBackendsView page={{ state: "ok", ready: true, lost: 0, troubles: [], backends: [{ ...staff, status: "off" }, { ...staff, short: "lab", name: "Lab", status: "no_models", waits: true, limit: null, keyLimit: null, keys: 0, models: [] }, { ...staff, short: "old", name: "Old", status: "deleting", keys: 0, models: [] }] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Delete Example partner" })).toBeEnabled();
    await expect(canvas.queryByRole("button", { name: "Delete Lab" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Delete Old" })).toBeEnabled();
    await expect(canvas.getByText(/Set the limits here too/)).toBeVisible();
    // No limit is an answer too.
    await userEvent.click(canvas.getByRole("button", { name: "Set limits of Lab" }));
    const dialog = within(await screen.findByRole("dialog"));
    await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "The other limit is enough");
    await expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
  },
};
/** Their owner left, so an Admin can delete it. */
export const OwnerLeft: Story = {
  tags: ["!design-system"],
  render: () => <PartnerBackendsView page={{ state: "ok", ready: true, lost: 0, troubles: [], backends: [{ ...staff, ownerLeft: true }] }} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Delete Example partner" }));
    const dialog = within(document.body).getByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    // It takes something from people, so it needs a note.
    await expect(within(dialog).getByRole("button", { name: "Delete" })).toBeDisabled();
  },
};

const offered: FellowBackend = { short: "acme", name: "Example partner", partner: "Pat Example", teams: [{ id: "owls", name: "Night Owls", lastDay: "May 14, 2027", whyNot: null }], models: ["acme/claude-haiku-5-5", "acme/claude-opus-5-6"], lastDay: "May 15, 2027", trouble: null, whyNot: null };
const key: OwnKey = { id: "a", name: "Night Owls project", kind: "MODELS", models: ["acme/claude-haiku-5-5"], environment: null, stopped: null, canTurnOff: true, lastDay: "May 15, 2027", use: null, owner: "PARTNER" };

/** A fellow's page about keys, with the ones for a partner's project apart. */
export const AFellowsKeys: Story = {
  render: () => <OwnKeysView own={{ team: null, may: ["code"], keys: [], limits: [], whyNot: null }} teams={[]} partners={[key]} backends={[offered, { ...offered, short: "lab", name: "Lab", whyNot: "You have a key for this backend. If you lost it, turn it off and make a new one." }]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "New key for Example partner" })).toHaveAttribute("href", "/me/keys/new?partner=acme");
    await expect(canvas.getByRole("link", { name: "New key for Night Owls on Example partner" })).toHaveAttribute("href", "/me/keys/new?partner=acme&team=owls");
    await expect(canvas.queryByRole("link", { name: "New key for Lab" })).toBeNull();
    await expect(canvas.getByRole("list", { name: "Your keys for a partner's project" })).toHaveTextContent("acme/claude-haiku-5-5");
  },
};
/** They read who may see their prompts before they make one. */
export const AFellowMakesOne: Story = {
  render: () => <NewPartnerKey backend={offered} address="https://router.example/v1" />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ key: "sk-made-up-1", name: "Project", expires: "2027-05-16T04:00:00.000Z" }, 201));
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/may be able to read your prompts/)).toBeVisible();
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Project");
    await userEvent.click(canvas.getByRole("checkbox", { name: "acme/claude-opus-5-6" }));
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await expect(await canvas.findByRole("textbox", { name: "The key" })).toHaveValue("sk-made-up-1");
    await expect(canvas.getByText("https://router.example/v1")).toBeVisible();
    await expect(canvas.getByText("acme/claude-haiku-5-5")).toBeVisible();
    await expect(bodyOf(fetcher.mock.calls[0])).toEqual({ backend: "acme", name: "Project", models: ["acme/claude-haiku-5-5"] });
    await userEvent.click(canvas.getByRole("button", { name: "I've saved it" }));
  },
};
/** Enter in the search only searches. */
export const EnterInTheSearch: Story = {
  tags: ["!design-system"],
  render: () => <NewPartnerKey backend={{ ...offered, models: Array.from({ length: 9 }, (_, at) => `acme/model-${at + 1}`) }} address="https://router.example/v1" />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ key: "sk-made-up-1" }, 201));
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Project");
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search the models" }), "model-7{Enter}");
    await expect(canvas.getAllByRole("checkbox")).toHaveLength(1);
    await expect(fetcher).not.toHaveBeenCalled();
    await expect(canvas.getByRole("button", { name: "Make the key" })).toBeEnabled();
  },
};
/** For the team's hosted project. What people type into it can be read too. */
export const AKeyForATeam: Story = {
  render: () => <NewPartnerKey backend={offered} team={offered.teams[0]} address="https://router.example/v1" />,
  play: async ({ canvasElement }) => {
    const fetcher = spyOn(window, "fetch").mockImplementation(answer({ key: "sk-made-up-1", name: "Host", expires: "2027-05-15T04:00:00.000Z" }, 201));
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/what people type into your project/)).toBeVisible();
    await expect(canvas.getByText(/It works until May 14, 2027/)).toBeVisible();
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Host");
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Pick what the team uses it for.");
    await userEvent.click(canvas.getByRole("combobox", { name: "What the team uses it for" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "Production" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Make the key" }));
    await expect(await canvas.findByRole("textbox", { name: "The key" })).toHaveValue("sk-made-up-1");
    await expect(bodyOf(fetcher.mock.calls[0])).toEqual({ backend: "acme", name: "Host", models: offered.models, team: { id: "owls", environment: "PRODUCTION" } });
    await userEvent.click(canvas.getByRole("button", { name: "I've saved it" }));
  },
};
/** The answer got cut off, and the key can be there. */
export const AFellowsKeyIsUnclear: Story = {
  tags: ["!design-system"],
  render: () => <NewPartnerKey backend={offered} address="https://router.example/v1" />,
  play: async ({ canvasElement }) => {
    spyOn(window, "fetch").mockImplementation(async () => new Response('{"key":"sk-ma', { status: 201 }));
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), "Project");
    await userEvent.click(canvas.getByRole("button", { name: "Make the key" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("We couldn't tell if the key was made.");
  },
};
/** On top of every page of the partner. */
export const StoppedWorking: Story = {
  render: () => <BackendTrouble troubles={[{ short: "acme", name: "Example partner", kind: "key", since: "2027-03-02" }, { short: "lab", name: "Lab", kind: "limit", since: null }]} words={FOR_OWNER} hrefOf={(short) => `/partner/models/${short}`} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first, second] = within(canvas.getByRole("region", { name: "Needs attention" })).getAllByRole("listitem");
    await expect(first).toHaveTextContent("Example partner doesn't work right now");
    await expect(first).toHaveTextContent("Put in a new key. Since Mar 2, 2027.");
    await expect(second).toHaveTextContent("at its limit for this month");
    await expect(canvas.getByRole("link", { name: "Example partner" })).toHaveAttribute("href", "/partner/models/acme");
  },
};
/** They have a key, and can't fix it themselves. */
export const StoppedForAFellow: Story = {
  render: () => <OwnKeysView own={{ team: null, may: [], keys: [], limits: [], whyNot: null }} teams={[]} backends={[{ ...offered, trouble: FOR_FELLOW.key }]} />,
  play: async ({ canvasElement }) => void (await expect(within(canvasElement).getByRole("list", { name: "Partners' backends" })).toHaveTextContent("The partner sees that too.")),
};
