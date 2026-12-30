import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { RolesView } from "../../app/me/team/roles/roles-view";
import { Toaster } from "../../components/ui/sonner";
import type { DashboardPages } from "../../lib/dashboard/pages";
import type { TeamRoles } from "../../lib/team-badges/roles";
import { TEAM_BADGES } from "../../lib/team-badges/sets";

const put = createFetchStub(() => jsonResponse({ ok: true }));
const pages: DashboardPages = [{ url: "/me", title: "Overview" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "All teams" }];

const [ana, ben, maya, omar] = ["Ana Lima", "Ben Cole", "Maya Okafor", "Omar Haddad"].map((name) => ({ member: name.split(" ")[0]!.toLowerCase(), name, you: name === "Maya Okafor" })) as [TeamRoles["people"][number], TeamRoles["people"][number], TeamRoles["people"][number], TeamRoles["people"][number]];
const owls: TeamRoles = {
  id: "owls",
  name: "Night Owls",
  cohort: "C12, Spring",
  roles: TEAM_BADGES.WEB_DEV!.roles,
  people: [ana, ben, maya, omar],
  sprints: [
    { sprint: 1, weeks: [3, 4], is: "over", holders: { TPM: maya, DEVOPS: ben, SECURITY: ana } },
    { sprint: 2, weeks: [5, 6], is: "now", holders: { TPM: ana, DEVOPS: { member: null, name: "Gus Hale" } } },
    { sprint: 3, weeks: [7, 8], is: "ahead", holders: { TPM: ben } },
    { sprint: 4, weeks: [9, 10], is: "ahead", holders: {} },
    { sprint: 5, weeks: [11, 12, 13], is: "ahead", holders: {} },
  ],
};

const meta = {
  title: "Pages/Team roles",
  component: RolesView,
  args: { frame: { publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", pages, current: "/me/team" }, teams: [owls] },
  parameters: { pathname: "/me/team/roles" },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  beforeEach: put.install,
} satisfies Meta<typeof RolesView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every sprint on one page. A pick of a sprint that's over stays, and what's empty can still be filled in. */
export const WholeSemester: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 3 }).map(({ textContent }) => textContent)).toEqual(["Sprint 1Over", "Sprint 2Now", "Sprint 3", "Sprint 4", "Sprint 5"]);
    await expect(canvas.queryByRole("combobox", { name: "TPM in Sprint 1" })).toBeNull();
    await expect(canvas.getByRole("combobox", { name: "Platform in Sprint 1" })).toBeEnabled();
    await expect(canvas.getByRole("combobox", { name: "TPM in Sprint 2" })).toHaveTextContent("Ana Lima");
    await expect(canvas.getByRole("combobox", { name: "DevOps in Sprint 2" })).toHaveTextContent("Gus Hale (not on the team now)");
  },
};

/** It saves as soon as someone is picked, and says who was there before. */
export const PicksSomeone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("combobox", { name: "TPM in Sprint 3" });
    await userEvent.click(box);
    await userEvent.click(await within(document.body).findByRole("option", { name: "Maya Okafor (you)" }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(JSON.parse(String((put.spy.mock.calls as unknown as [string, RequestInit][])[0]![1].body))).toEqual({ teamId: "owls", sprint: 3, role: "TPM", member: "maya", seen: "ben" });
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    await expect(await within(document.body).findByText("Maya Okafor has TPM in Sprint 3")).toBeInTheDocument();
    await waitFor(() => expect(box).toHaveFocus());
    // The list is closed for good a moment later.
    await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
  },
};

/** Keys only save once a name is picked in the open list. Before, an arrow or a letter in the closed one saved the next name. */
export const WithTheKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole("combobox", { name: "TPM in Sprint 3" });
    const list = within(document.body);
    for (const key of ["{ArrowDown}", "{ArrowUp}", "m"]) {
      box.focus();
      await userEvent.keyboard(key);
      await waitFor(() => expect(list.getByRole("listbox")).toBeVisible());
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(list.queryByRole("listbox")).toBeNull());
    }
    await expect(put.spy).not.toHaveBeenCalled();
    await expect(box).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(list.getByRole("option", { name: "Ben Cole" })).toHaveFocus());
    await userEvent.keyboard("{Home}{Enter}");
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(JSON.parse(String((put.spy.mock.calls as unknown as [string, RequestInit][])[0]![1].body))).toEqual({ teamId: "owls", sprint: 3, role: "TPM", member: null, seen: "ben" });
    await waitFor(() => expect(box).toHaveFocus());
    // The list is closed for good a moment later.
    await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
  },
};

export const TwoTeams: Story = { args: { teams: [owls, { ...owls, id: "boats", name: "Paper Boats", people: [maya], sprints: owls.sprints.map((sprint) => ({ ...sprint, holders: {} })) }] } };
