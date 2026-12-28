import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { VoicesView } from "@/app/admin/tokens/voices/voices-view";
import type { AccountVoices, RouterVoices } from "@/lib/ai/voice-list";

const meta = { title: "Pages/RouterVoices", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const voice = (name: string) => ({ name, id: `made0up0${name}00000000` });
const own = { voices: [voice("calm"), voice("bright")], default: "calm" };
const use: RouterVoices = { state: "ok", voices: [voice("calm"), voice("bright"), voice("deep")], default: "calm", set: true, own, max: 20 };
const seen = { voices: use.voices, default: "calm" };
/** Silence, so nothing is loaded from anywhere. */
const SILENCE = "data:audio/wav;base64,UklGRiUAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQEAAACA";
const names = ["Calm", "Bright", "Storyteller", "Radio host", "Whisper", "Señor Eco", "Robot", "Grandma", "Announcer", "Coach", "Captain", "<b>Bold</b>"];
const account: AccountVoices = { state: "ok", more: false, voices: names.map((name) => ({ id: voice(name.toLowerCase().replace(/[^a-z]/g, "")).id, name, sample: name === "Robot" ? null : SILENCE })) };

const saying = (body: object, status = 200) => spyOn(window, "fetch").mockImplementation(async () => new Response(JSON.stringify(body), { status }));

/** The list, and every change to it asks why first. */
export const Voices: Story = {
  render: () => <VoicesView use={use} account={account} />,
  play: async ({ canvasElement }) => {
    const send = saying({ ok: true });
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    try {
      await expect(canvas.getAllByRole("listitem")).toHaveLength(3);
      await expect(canvas.getByRole("button", { name: "Listen to calm" })).toBeVisible();
      // The default can't be removed, and a voice that isn't in the account has nothing to listen to.
      await expect(canvas.queryByRole("button", { name: "Remove calm" })).toBeNull();
      await expect(canvas.queryByRole("button", { name: "Listen to deep" })).toBeNull();
      await userEvent.click(canvas.getByRole("button", { name: "Remove deep" }));
      const dialog = within(await body.findByRole("dialog", { name: "Remove deep?" }));
      await waitFor(() => expect(dialog.getByText(/Apps that ask for deep stop speaking/)).toBeVisible());
      await expect(dialog.getByRole("button", { name: "Remove" })).toBeDisabled();
      await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Too slow");
      await userEvent.click(dialog.getByRole("button", { name: "Remove" }));
      await expect(send).toHaveBeenCalledExactlyOnceWith("/api/admin/router-voices", expect.objectContaining({ method: "PUT", body: JSON.stringify({ list: own, seen, note: "Too slow" }) }));
      await waitFor(() => expect(canvas.getByRole("heading", { name: "Voices fellows can use" })).toHaveFocus());
    } finally {
      send.mockRestore();
    }
  },
};

/** Pick one from the account. The name for apps is filled in, and can be another. */
export const Add: Story = {
  render: () => <VoicesView use={use} account={account} />,
  play: async ({ canvasElement }) => {
    const send = saying({ ok: true });
    const body = within(canvasElement.ownerDocument.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Add voice" }));
      const dialog = within(await body.findByRole("dialog", { name: "Add a voice" }));
      await waitFor(() => expect(dialog.getByText("The first 8 of 10. Type part of a name to find more.")).toBeVisible());
      await userEvent.type(dialog.getByRole("textbox", { name: "Find a voice" }), "bold");
      // Their names are only text.
      await waitFor(() => expect(dialog.getByRole("radio", { name: "<b>Bold</b>" })).toBeVisible());
      await userEvent.clear(dialog.getByRole("textbox", { name: "Find a voice" }));
      await userEvent.type(dialog.getByRole("textbox", { name: "Find a voice" }), "eco");
      await userEvent.click(dialog.getByRole("radio", { name: "Señor Eco" }));
      const name = dialog.getByRole("textbox", { name: "Name in apps" });
      await expect(name).toHaveValue("senor-eco");
      await userEvent.clear(name);
      await userEvent.type(name, "Calm");
      await expect(name).toHaveAccessibleDescription("Another voice has that name.");
      await userEvent.clear(name);
      await userEvent.type(name, "eco");
      await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "For the demo");
      await userEvent.click(dialog.getByRole("button", { name: "Add voice" }));
      const list = { voices: [...use.voices, { name: "eco", id: voice("seoreco").id }], default: "calm" };
      await waitFor(() => expect(send).toHaveBeenCalledOnce());
      await expect(JSON.parse(send.mock.calls[0]![1]!.body as string)).toMatchObject({ list: { default: "calm", voices: list.voices.map(({ name: each }) => ({ name: each })) } });
    } finally {
      send.mockRestore();
    }
  },
};

/** Without a list to pick from, an id works too. Someone else's change stops this one. */
export const TypeAnId: Story = {
  render: () => <VoicesView use={use} account={{ state: "not_allowed" }} />,
  play: async ({ canvasElement }) => {
    const send = saying({ message: "Someone changed the voices in the meantime, so nothing changed. Reload the page to see them." }, 409);
    const body = within(canvasElement.ownerDocument.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Add voice" }));
      const dialog = within(await body.findByRole("dialog", { name: "Add a voice" }));
      await waitFor(() => expect(dialog.getByText(/can't list voices/)).toBeVisible());
      const id = dialog.getByRole("textbox", { name: "ElevenLabs voice id" });
      await expect(id).toHaveAccessibleDescription(/Nobody checks this id/);
      await userEvent.type(id, "a/b");
      await expect(id).toBeInvalid();
      await userEvent.clear(id);
      await userEvent.type(id, voice("other").id);
      await userEvent.type(dialog.getByRole("textbox", { name: "Name in apps" }), "other");
      await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "For the demo");
      await userEvent.click(dialog.getByRole("button", { name: "Add voice" }));
      await expect(await dialog.findByRole("alert")).toHaveTextContent("Someone changed the voices");
      await expect(id).toHaveValue(voice("other").id);
    } finally {
      send.mockRestore();
    }
  },
};

export const RenameTheDefault: Story = {
  render: () => <VoicesView use={use} account={account} />,
  play: async ({ canvasElement }) => {
    const send = saying({ ok: true });
    const body = within(canvasElement.ownerDocument.body);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Rename calm" }));
      const dialog = within(await body.findByRole("dialog", { name: "Rename calm" }));
      const name = dialog.getByRole("textbox", { name: "New name" });
      await userEvent.clear(name);
      await userEvent.type(name, "soft");
      await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Clearer");
      await userEvent.click(dialog.getByRole("button", { name: "Rename" }));
      await waitFor(() => expect(send).toHaveBeenCalledOnce());
      await expect(JSON.parse(send.mock.calls[0]![1]!.body as string)).toMatchObject({ list: { default: "soft", voices: [{ name: "soft", id: voice("calm").id }, voice("bright"), voice("deep")] } });
    } finally {
      send.mockRestore();
    }
  },
};

/** The router's own list has nothing to go back to. */
export const RoutersOwn: Story = {
  render: () => <VoicesView use={{ state: "ok", ...own, set: false, own, max: 2 }} account={{ state: "no_key" }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/This is the router's own list/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Use the router's own list" })).toBeNull();
    await expect(canvas.getByText("2 voices is the most.")).toBeVisible();
  },
};

export const NotSetUp: Story = { render: () => <VoicesView use={{ state: "off" }} account={{ state: "off" }} /> };
export const NoAnswer: Story = { render: () => <VoicesView use={{ state: "unavailable" }} account={{ state: "failed" }} /> };
