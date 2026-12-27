import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ClosedAccountView } from "../../app/admin/people/closed/[id]/closed-account-view";

const cohort = "C12";

const meta = {
  title: "Pages/Closed account",
  component: ClosedAccountView,
  parameters: { pathname: "/admin/people/closed/noor" },
  args: {
    account: {
      id: "noor",
      name: "Noor Haddad",
      email: "noor.haddad@example.com",
      githubLogin: "example-noor-haddad",
      roles: ["FELLOW"],
      closed: { at: new Date("2027-03-02T15:00:00Z"), by: "Carlos Benitez" },
      places: [cohort, "Friday"],
      keys: [{ routerId: "1a1a1a1a", kind: "CODE" }, { routerId: "2b2b2b2b", kind: "MODELS" }],
      work: [
        { itemId: "one", week: 1, position: 1, cohort, title: "The longest name", progress: "turned-in", submittedAt: new Date("2027-02-01T17:00:00Z"), submissionId: "s1" },
        { itemId: "two", week: 1, position: 2, cohort, title: "Thirsty plants", progress: "started", submittedAt: null, submissionId: "s2" },
        { itemId: "three", week: 2, position: 1, cohort, title: "Library hold", progress: "excused", submittedAt: null, submissionId: null },
        { itemId: "four", week: 2, position: 2, cohort, title: "Vet office", progress: "not-excused", submittedAt: null, submissionId: null },
      ],
      voice: [],
      tokens: [{ itemId: "one", week: 1, title: "The longest name", used: { requests: 3, tokensIn: 4200, tokensOut: 600, tokensCached: null, tokensStored: null, cachedOf: 0, people: 1 }, features: { HINTS: 1800, INTERVIEWER: 3000 } }],
    },
  },
} satisfies Meta<typeof ClosedAccountView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WhatsKept: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "The longest name" })).toHaveAttribute("href", "/homework/review/s1");
    // Asked to be excused and never started, so there's nothing to open.
    await expect(canvas.queryByRole("link", { name: "Library hold" })).toBeNull();
    await expect(canvas.getByText(/by Carlos Benitez/)).toBeVisible();
  },
};

export const NothingLeftBehind: Story = { args: { account: { ...meta.args.account, name: "", githubLogin: null, places: [], keys: [], work: [], tokens: [], closed: null } } };
