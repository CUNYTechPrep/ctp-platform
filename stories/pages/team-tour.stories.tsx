import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { Tour } from "../../components/tours/tour";
import { TEAM_STEPS, type StepId, type TeamPage } from "../../lib/tours/steps";
import { TEAM_ANSWERS, TEAM_QUESTIONS } from "../../lib/tours/team";

const page: TeamPage = {
  tour: "TEAM",
  steps: [...TEAM_STEPS],
  done: [],
  turnedIn: null,
  team: "Night Owls",
  board: "owls",
  people: ["3", "4", "5", "6"].map((id) => ({ id, text: id })),
  sprint: { sprint: 1, weeks: ["Weeks 3 and 4", "Weeks 5 and 6", "Weeks 7 and 8"].map((text, at) => ({ id: String(at + 1), text })) },
  ...TEAM_QUESTIONS,
};
const RIGHT: Partial<Record<StepId, string>> = { people: "5", plan: "1", ...TEAM_ANSWERS };
const api = createFetchStub(() => jsonResponse({}));
const meta = {
  title: "Pages/Team tour",
  component: Tour,
  args: { itemId: "tour", userId: "maya", first: page, excuse: null },
  parameters: { pathname: "/homework/week/2/team-tour" },
  beforeEach: ({ args }) => {
    const { first } = args;
    let done: StepId[] = first.done;
    const stop = api.install();
    api.spy.mockImplementation(async (_url, init) => {
      const { step, answer } = JSON.parse(String(init?.body)) as { step: StepId; answer?: string };
      if (!done.includes(step) && RIGHT[step] !== answer) return jsonResponse({ error: "validation", message: "Not quite. Open Sprint recap and look at the order of the teams." }, 422);
      done = [...new Set([...done, step])];
      return jsonResponse({ page: { ...first, done, turnedIn: first.steps.every((one) => done.includes(one)) ? "Friday, February 12 at 1:00 PM" : null } });
    });
    return stop;
  },
} satisfies Meta<typeof Tour>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Every stop, with a wrong answer in the last one. */
export const ToTheEnd: Story = {
  play: async ({ canvas }) => {
    // The board of the team that the tour is about, also for someone on two teams.
    await expect(canvas.getByRole("link", { name: "Open the board" })).toHaveAttribute("href", "/me/team/planning/work?team=owls");
    const answer = async (stop: string, choice: string) => {
      const part = within(canvas.getByRole("region", { name: stop }));
      await userEvent.click(part.getByRole("radio", { name: choice }));
      await userEvent.click(part.getByRole("button", { name: "Check" }));
      return part;
    };
    for (const [stop, choice] of [["Who's on it", "5"], ["The sprint", "Weeks 3 and 4"], ["Standup notes", "The TPM of the sprint, for all of us"], ["Planning", "Someone on the team"]] as const) {
      await answer(stop, choice);
      await waitFor(() => expect(canvas.getByRole("region", { name: `${stop} , done` })).toBeVisible());
    }
    const recap = await answer("Sprint recap", "The team with the most badges");
    await expect(await recap.findByRole("alert")).toHaveTextContent("Not quite.");
    await answer("Sprint recap", "The first one in the alphabet");
    await waitFor(() => expect(canvas.getByText("That's the whole tour. It was turned in Friday, February 12 at 1:00 PM.")).toBeVisible());
  },
};
export const Start: Story = {};
/** A team that plans somewhere else, or that has no project, has two stops. */
export const TwoStops: Story = { args: { first: { ...page, steps: ["people", "recap"], sprint: null, team: "Paper Boats" } } };
/** Someone who isn't on a team anymore. */
export const NoTeam: Story = { args: { first: { ...page, steps: [], done: ["people"], team: null, sprint: null } } };
/** Someone changed to a team without the steps that were left. */
export const NothingLeft: Story = {
  args: { first: { ...page, steps: ["people", "recap"], done: ["people", "recap"], sprint: null } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Turn in the tour" }));
    await waitFor(() => expect(canvas.getByText(/^That's the whole tour\./)).toBeVisible());
    await expect(canvas.queryByRole("button", { name: "Turn in the tour" })).toBeNull();
  },
};
/** The connection is gone when they turn it in. */
export const NotTurnedIn: Story = {
  args: NothingLeft.args,
  play: async ({ canvas }) => {
    api.spy.mockRejectedValueOnce(new TypeError("no network"));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in the tour" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("The platform can't be reached right now.");
    await expect(canvas.getByRole("button", { name: "Turn in the tour" })).toBeVisible();
  },
};
/** Someone turned it in on a team with two stops, and is on one with more now. */
export const MoreStopsLater: Story = {
  args: { first: { ...page, done: ["people", "recap"], turnedIn: "Friday, February 12 at 1:00 PM" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("region", { name: "Planning" })).toBeVisible();
    await expect(canvas.queryByRole("radio")).toBeNull();
  },
};
/** What a TA or an instructor sees. */
export const Looking: Story = { args: { looking: true, first: { ...page, team: null } } };
