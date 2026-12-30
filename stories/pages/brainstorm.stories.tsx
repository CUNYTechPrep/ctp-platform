import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { BrainstormView } from "../../app/me/team/brainstorm/brainstorm-view";
import { Toaster } from "../../components/ui/sonner";
import { tellSignedOut } from "../../lib/auth/signed-out";
import { forgetChats } from "../../lib/brainstorm/forget-chats";
import { chatKeeper, chatKey, NO_CHAT } from "../../lib/brainstorm/kept-chat";
import { MAX_DRAFTS, type Brainstorm, type DraftIssue, type Issue, type Reply } from "../../lib/brainstorm/shapes";
import type { DashboardPages } from "../../lib/dashboard/pages";

const reply = (body: Reply) => async () => jsonResponse(body);
const send = createFetchStub(() => jsonResponse({}));
const calls = () => (send.spy.mock.calls as unknown as [string, RequestInit][]).map(([, { body }]) => JSON.parse(String(body)));
const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
const issue = (number: number, title: string, team: string | null = null): Issue => ({ key: `r#${number}`, number, title, url: `https://github.com/example/map/issues/${number}`, team, open: true });
const draft = (title: string, more: Partial<DraftIssue> = {}): DraftIssue => ({ title, done: "Someone types a campus and sees only its places.", week: 8, labels: ["type: feature"], blockedBy: [], ...more });
const answered = (drafts: DraftIssue[] = [], say = "Start with one campus. Who would try it first?"): Reply => ({ ai: "answered", say, drafts, leftOut: 0, left: 11 });

const owls: Brainstorm = {
  id: "owls",
  name: "Night Owls",
  northStar: "Students without a quiet home find a place to study within ten minutes.",
  repoUrl: "https://github.com/example/map",
  hasIssues: true,
  issues: [issue(8, "Place details"), issue(12, "Search the spots by campus"), issue(3, "Send readings to the map", "Day Larks")],
  labels: [],
  weeks: [{ week: 7, due: "2027-03-12T20:00:00.000Z" }, { week: 8, due: "2027-03-19T20:00:00.000Z" }],
  left: 12,
  shares: ["Day Larks"],
};

function Own({ page }: { page: Brainstorm }) {
  return (
    <>
      <BrainstormView frame={{ pages, current: "/me/team" }} teams={[{ id: page.id, name: page.name }]} page={page} userId="maya" />
      <Toaster />
    </>
  );
}

const meta = { title: "Pages/Brainstorm", component: Own, parameters: { layout: "fullscreen", nextjs: { appDirectory: true } }, args: { page: owls }, beforeEach: () => {
  localStorage.clear();
  return send.install();
} } satisfies Meta<typeof Own>;
export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const say = async (canvas: Canvas, text: string) => {
  await userEvent.type(canvas.getByRole("textbox", { name: "Your message" }), text);
  await userEvent.click(canvas.getByRole("button", { name: "Send" }));
};

export const Fresh: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/find a place to study within ten minutes/)).toBeVisible();
    await expect(canvas.getByText(/The platform doesn't show your chat to anyone else/)).toBeVisible();
    await expect(canvas.getByText(/It stays on this device, in this browser, until you start over, sign out or stay away for 30 days/)).toBeVisible();
    await expect(canvas.getByRole("log", { name: "Messages" }).textContent).toBe("");
    await expect(canvas.queryByRole("button", { name: "Start over" })).toBeNull();
  },
};
export const NoNorthStarOrIssues: Story = { args: { page: { ...owls, northStar: "", hasIssues: false, issues: [], repoUrl: null, shares: [] } } };

/** Each question brings the session along, and a draft in the answer shows up under Drafts. */
export const TalksItThrough: Story = {
  play: async ({ canvas }) => {
    send.spy.mockImplementation(reply(answered([draft("Search spots by campus", { blockedBy: [issue(3, "Send readings to the map", "Day Larks")] })])));
    await say(canvas, "People ask for a search");
    const drafts = within(canvas.getByRole("region", { name: "Drafts" }));
    await waitFor(() => expect(drafts.getByRole("heading", { level: 3, name: "Search spots by campus" })).toBeVisible());
    await expect(canvas.getByRole("status")).toHaveTextContent("There's a new draft under Drafts.");
    await expect(drafts.getByText(/issue like it already/)).toBeVisible();
    const link = drafts.getByRole("link", { name: /^Open on GitHub/ });
    await expect(new URL(link.getAttribute("href")!).searchParams.get("title")).toBe("Search spots by campus");
    await say(canvas, "Only one campus");
    await waitFor(() => expect(calls()).toHaveLength(2));
    await expect(calls()[1]).toEqual({ teamId: "owls", messages: [{ fromAi: false, text: "People ask for a search" }, { fromAi: true, text: "Start with one campus. Who would try it first?" }, { fromAi: false, text: "Only one campus" }], drafts: ["Search spots by campus"] });
    await waitFor(() => expect(canvas.getByText("11 answers left today, for the whole team")).toBeVisible());
  },
};
export const StartsOver: Story = {
  play: async ({ canvas }) => {
    send.spy.mockImplementation(reply(answered([draft("Dark map")])));
    await say(canvas, "Colors at night");
    await waitFor(() => expect(canvas.getByText("Colors at night")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Start over" }));
    await waitFor(() => expect(canvas.queryByText("Colors at night")).toBeNull());
    await expect(canvas.queryByRole("heading", { name: "Dark map" })).toBeNull();
    // Starting over gives no new answers.
    await expect(canvas.getByText("11 answers left today, for the whole team")).toBeVisible();
  },
};
/** Leaving the page and coming back: the chat, the drafts, a draft that's half written and what isn't sent are still there. Another account sees none of it. */
export const ComesBack: Story = {
  render: function Back({ page }) {
    const [who, setWho] = useState<string | null>("maya");
    return (
      <>
        {[["Leave", null], ["Come back", "maya"], ["Someone else comes", "ben"]].map(([text, next]) => <button key={text} type="button" onClick={() => setWho(next!)}>{text}</button>)}
        {who && <BrainstormView frame={{ pages, current: "/me/team" }} teams={[{ id: page.id, name: page.name }]} page={page} userId={who} />}
      </>
    );
  },
  play: async ({ canvas }) => {
    const press = (name: string) => userEvent.click(canvas.getByRole("button", { name }));
    send.spy.mockImplementation(reply(answered([draft("Dark map")])));
    await say(canvas, "Colors at night");
    await waitFor(() => expect(canvas.getByRole("heading", { name: "Dark map" })).toBeVisible());
    await userEvent.type(canvas.getByRole("textbox", { name: "Your message" }), "And in the morning");
    await press("Write a draft");
    await userEvent.type(canvas.getByLabelText("Title"), "Bright map");
    await press("Leave");
    await expect(canvas.queryByText("Colors at night")).toBeNull();
    await press("Come back");
    await expect(await canvas.findByText("Colors at night")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Dark map" })).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Your message" })).toHaveValue("And in the morning");
    await expect(canvas.getByLabelText("Title")).toHaveValue("Bright map");
    await press("Someone else comes");
    await expect(canvas.queryByText("Colors at night")).toBeNull();
    await expect(canvas.getByRole("textbox", { name: "Your message" })).toHaveValue("");
    await press("Come back");
    await userEvent.click(await canvas.findByRole("button", { name: "Start over" }));
    await userEvent.click(within(await within(document.body).findByRole("dialog")).getByRole("button", { name: "Start over" }));
    await waitFor(() => expect(canvas.queryByText("Colors at night")).toBeNull());
    await expect(Object.keys(localStorage).filter((key) => key.startsWith("ctp-brainstorm:"))).toEqual([]);
  },
};
/** Two tabs have the same chat. What's typed in this one stays when the other goes on, and signing out over there empties it. */
export const TwoTabs: Story = {
  play: async ({ canvas }) => {
    const box = canvas.getByRole("textbox", { name: "Your message" });
    await userEvent.type(box, "And in the morning");
    const key = Object.keys(localStorage).find((one) => one.startsWith("ctp-brainstorm:"))!;
    const other = JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), text: "", messages: [{ fromAi: false, text: "Colors at night" }] });
    localStorage.setItem(key, other);
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: other }));
    await expect(await canvas.findByText("Colors at night")).toBeVisible();
    await expect(box).toHaveValue("And in the morning");
    // It isn't written back, or the two would never stop.
    await expect(localStorage.getItem(key)).toBe(other);
    localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: null }));
    await waitFor(() => expect(canvas.queryByText("Colors at night")).toBeNull());
    await expect(localStorage.getItem(key)).toBeNull();
  },
};
/** The other tab talked on while the AI was answering here. The two aren't mixed, and the message stays in the box. */
export const TalkedOnElsewhere: Story = {
  play: async ({ canvas }) => {
    let come: (answer: Response) => void = () => {};
    send.spy.mockImplementation(() => new Promise<Response>((done) => (come = done)));
    await say(canvas, "Colors at night");
    await waitFor(() => expect(calls()).toHaveLength(1));
    const key = Object.keys(localStorage).find((one) => one.startsWith("ctp-brainstorm:"))!;
    const other = JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), text: "", messages: [{ fromAi: false, text: "Bigger buttons" }] });
    localStorage.setItem(key, other);
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: other }));
    await expect(await canvas.findByText("Bigger buttons")).toBeVisible();
    come(jsonResponse(answered([draft("Dark map")])));
    await expect(await canvas.findByText(/This chat went on in another tab/)).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Dark map" })).toBeNull();
    await expect(canvas.getByRole("textbox", { name: "Your message" })).toHaveValue("Colors at night");
    // And they signed out over there.
    tellSignedOut();
    await waitFor(() => expect(canvas.getByRole("textbox", { name: "Your message" })).toHaveValue(""));
  },
};
/** Signing out in this tab while the AI is answering. The answer comes too late, and nothing is left in the browser. */
export const SigningOutWhileItAnswers: Story = {
  play: async ({ canvas }) => {
    let come: (answer: Response) => void = () => {};
    send.spy.mockImplementation(() => new Promise<Response>((done) => (come = done)));
    await say(canvas, "Colors at night");
    await waitFor(() => expect(calls()).toHaveLength(1));
    await waitFor(() => expect(Object.keys(localStorage).some((key) => key.startsWith("ctp-brainstorm:"))).toBe(true));
    forgetChats();
    await waitFor(() => expect(canvas.getByRole("textbox", { name: "Your message" })).toHaveValue(""));
    come(jsonResponse(answered([draft("Dark map")])));
    await new Promise((done) => setTimeout(done, 100));
    await expect(canvas.queryByText("Colors at night")).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Dark map" })).toBeNull();
    await expect(Object.keys(localStorage).filter((key) => key.startsWith("ctp-brainstorm:"))).toEqual([]);
  },
};
/** The page is full, and the AI writes another draft. The page says so, and every draft stays, also after coming back. */
export const TooManyDrafts: Story = {
  beforeEach: () => {
    chatKeeper(chatKey("maya", "owls")).keep({ ...NO_CHAT, drafts: Array.from({ length: MAX_DRAFTS }, (_, at) => ({ ...draft(`Feature number ${at + 1}`), id: at + 1, used: false })) });
  },
  play: async ({ canvas }) => {
    const drafts = within(canvas.getByRole("region", { name: "Drafts" }));
    await waitFor(() => expect(drafts.getAllByRole("heading", { level: 3 })).toHaveLength(MAX_DRAFTS));
    send.spy.mockImplementation(reply(answered([draft("Dark map")])));
    await say(canvas, "One more");
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent(`You can have ${MAX_DRAFTS} drafts here. Remove one to make room, and ask again.`));
    await expect(drafts.getAllByRole("heading", { level: 3 })).toHaveLength(MAX_DRAFTS);
    await expect(chatKeeper(chatKey("maya", "owls")).read().drafts).toHaveLength(MAX_DRAFTS);
  },
};
/** Some browsers don't keep anything. Then the page says so, and asks before someone leaves. */
export const ABrowserThatKeepsNothing: Story = {
  beforeEach: () => {
    const refuse = spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("refused");
    });
    return () => refuse.mockRestore();
  },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Your message" }), "Colors at night");
    await expect(await canvas.findByText(/Your browser doesn't keep this chat/)).toBeVisible();
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.click(canvas.getByRole("link", { name: "Your team" }));
    await expect(ask).toHaveBeenCalledOnce();
    ask.mockRestore();
  },
};
export const KeepsWhatWasTyped: Story = {
  play: async ({ canvas }) => {
    send.spy.mockImplementation(reply({ ai: "no answer", left: 12 }));
    await say(canvas, "Hello");
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("The AI didn't answer."));
    await expect(canvas.getByRole("textbox", { name: "Your message" })).toHaveValue("Hello");
    await expect(canvas.getByRole("log", { name: "Messages" }).textContent).toBe("");
  },
};
/** That message leaves the page, so a later question doesn't bring it along. */
export const ShowsWhereToGetHelp: Story = {
  play: async ({ canvas }) => {
    send.spy.mockImplementation(reply({ ai: "help", help: "You can call or text 988 at any hour." }));
    await say(canvas, "Something hard");
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("988"));
    await expect(canvas.getByRole("textbox", { name: "Your message" })).toHaveValue("");
    await expect(canvas.queryByText("Something hard")).toBeNull();
  },
};
export const NoAnswersLeft: Story = {
  args: { page: { ...owls, left: 0 } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No answers left today.")).toBeVisible();
    await userEvent.type(canvas.getByRole("textbox", { name: "Your message" }), "Still here");
    await expect(canvas.getByRole("button", { name: "Send" })).toBeDisabled();
  },
};

export const WritesADraft: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Write a draft" }));
    const form = within(canvas.getByRole("form", { name: "Write a draft" }));
    await userEvent.type(form.getByLabelText("Title"), "Show the noise now");
    await userEvent.type(form.getByLabelText("Done when"), "A place has its newest number.");
    await userEvent.selectOptions(form.getByLabelText("Week"), "8");
    await userEvent.type(form.getByRole("combobox", { name: "Blocked by" }), "readings");
    await userEvent.click(await within(document.body).findByRole("option", { name: /Send readings/ }));
    await userEvent.click(form.getByRole("button", { name: "Done" }));
    const link = canvas.getByRole("link", { name: /^Open on GitHub/ });
    const fields = new URL(link.getAttribute("href")!).searchParams;
    await expect(fields.get("milestone")).toBe("Week 8");
    await expect(fields.get("body")).toContain("Blocked by example/map#3");
    // It isn't sent anywhere.
    await expect(calls()).toEqual([]);
    await userEvent.click(canvas.getByRole("button", { name: /^Remove/ }));
    // It asks first.
    await userEvent.click(await within(document.body).findByRole("button", { name: "Remove" }));
    await expect(canvas.getByText(/^None yet/)).toBeVisible();
  },
};
