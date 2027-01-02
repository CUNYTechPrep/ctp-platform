import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { TeamsView } from "../../app/admin/cohorts/[slug]/teams/teams-view";
import { TaughtTeamsView } from "../../app/teaching/teams/taught-teams-view";
import type { Who } from "../../lib/permissions";
import type { TeamPerson, TeamRow, TeamsPage } from "../../lib/teams/service";

const post = createFetchStub(() => jsonResponse({ ok: true }));
const meta = { title: "Pages/Teams", parameters: { pathname: "/admin/cohorts/c12/teams" }, beforeEach: post.install } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const person = (id: string, name: string) => ({ id, name, email: `${id}@example.com` });
const on = (id: string, name: string, is: TeamPerson["is"] = null): TeamPerson => ({ ...person(id, name), since: new Date("2027-02-05T17:00:00Z"), is });
const owls: TeamRow = {
  plansHere: false, brainstorms: false,
  id: "owls", name: "Night Owls", track: "WEB_DEV", section: { id: "friday", name: "Friday 3:00 PM" }, noProject: false, project: "A map of quiet places to study at night", projectUrl: "https://night-owls.example.com", repoUrl: "https://github.com/example-night-owls/study-map", repoLabels: [],
  members: [on("ana", "Ana Lima"), on("maya", "Maya Okafor"), on("omar", "Omar Haddad", "dropped")],
  partners: [{ id: "tomas", name: "Tomas Reyes" }],
  before: [{ id: "stay", name: "Ben Cole", from: new Date("2027-02-05T17:00:00Z"), to: new Date("2027-02-20T17:00:00Z") }],
  keys: [{ routerId: "a1b2c3d4", environment: "STAGING", stopped: null, partner: false }, { routerId: "e5f6a7b8", environment: "PRODUCTION", stopped: null, partner: true }],
  may: ["generate", "summarize"],
};
const trains: TeamRow = { id: "trains", name: "Slow Trains", track: "DATA_SCIENCE", section: null, noProject: false, plansHere: true, brainstorms: false, project: "", projectUrl: null, repoUrl: null, repoLabels: [], members: [], partners: [], before: [], keys: null };
const page: TeamsPage = { cohort: { id: "c12", slug: "c12", name: "C12" }, term: "SPRING", running: "SPRING", teams: [owls, trains], sections: [{ id: "friday", name: "Friday 3:00 PM", track: "WEB_DEV" }, { id: "monday", name: "Monday 6:00 PM", track: "DATA_SCIENCE" }], mine: ["WEB_DEV"], people: { WEB_DEV: [person("ana", "Ana Lima"), person("ben", "Ben Cole"), person("maya", "Maya Okafor")] }, partners: [person("tomas", "Tomas Reyes"), person("ivy", "Ivy Chen")], shared: [], connects: ["WEB_DEV"] };
const actor: Who = { roles: ["STAFF"], staffRoles: ["WEB_DEV"], extraPermissions: [] };
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, JSON.parse(String(init.body)) as unknown]);

/** Staff of web dev change its teams, and only read the ones of data science. */
export const WebDevStaff: Story = {
  render: () => <TeamsView page={page} actor={actor} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const team = within(canvas.getByRole("article", { name: "Night Owls" }));
    await expect(team.getAllByRole("listitem").filter((item) => item.textContent?.includes(": key ")).map(({ textContent }) => textContent)).toEqual(["Staging: key a1b2c3d4", "Production: key e5f6a7b8. An EPL partner owns the model backend it uses"]);
    await expect(within(canvas.getByRole("article", { name: "Slow Trains" })).queryByRole("button")).toBeNull();
    await userEvent.click(team.getByRole("combobox", { name: "Add a fellow to Night Owls" }));
    // Whoever is on it isn't offered.
    await expect(within(document.body).getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["Ben Cole, ben@example.com"]);
    await userEvent.click(within(document.body).getByRole("option", { name: "Ben Cole, ben@example.com" }));
    await userEvent.click(team.getByRole("button", { name: "Add to Night Owls" }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await userEvent.click(team.getByRole("button", { name: "Take off Omar Haddad" }));
    const ask = within(await within(document.body).findByRole("dialog", { name: "Take Omar Haddad off Night Owls?" }));
    await expect(sent()).toHaveLength(1);
    await userEvent.click(ask.getByRole("button", { name: "Take off" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams/members", { teamId: "owls", userId: "ben", member: true }], ["/api/admin/teams/members", { teamId: "owls", userId: "omar", member: false }]]));
  },
};

/** One team, or more of them at once. Only for whoever handles their keys. */
export const ChangeModels: Story = {
  render: () => <TeamsView page={{ ...page, teams: [owls, { ...trains, track: "WEB_DEV", keys: [], may: [] }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("It can make a key for Text and Summaries.")).toBeVisible();
    await expect(canvas.getByText("It can't make a key for any model.")).toBeVisible();
    post.spy.mockImplementation(async (url) => jsonResponse({ ok: true, people: [{ id: "owls", name: "Night Owls", now: "Text", skip: null }, { id: "trains", name: "Slow Trains", now: "Nothing", skip: String(url).includes("check") ? null : "Another key is being made right now." }] }));
    await userEvent.click(canvas.getByRole("button", { name: "Change models of Night Owls" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await expect(dialog.queryByRole("combobox", { name: "Coding" })).toBeNull();
    await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.selectOptions(dialog.getByRole("combobox", { name: "Speech" }), "Give");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Slow Trains" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent("Changed 1 of 2 teams.Slow Trains: Another key is being made right now.");
    const body = { teams: ["owls", "trains"], give: ["speak"], take: [], note: "" };
    await expect(sent()).toEqual([["/api/admin/teams/models?check=1", body], ["/api/admin/teams/models", body]]);
  },
};

/** Picking the first partner turns planning here off, where whoever saves can see it. They can turn it on again. */
export const APartnersTeam: Story = {
  render: () => <TeamsView page={{ ...page, teams: [{ ...owls, partners: [], plansHere: true }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Night Owls" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    const plans = dialog.getByRole("checkbox", { name: "It plans on the platform" });
    await expect(plans).toBeChecked();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Tomas Reyes" }));
    await expect(plans).not.toBeChecked();
    await waitFor(() => expect(dialog.getByText(/^A partner's team has its own ways, so this is off/)).toBeVisible());
    await userEvent.click(plans);
    await expect(plans).toBeChecked();
    await userEvent.click(plans);
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([[expect.any(String), expect.objectContaining({ partners: ["tomas"], plansHere: false })]]));
  },
};

/** The partner wants its team to plan here, so its staff turn it on. The form says what that is without GitHub. */
export const APartnersTeamPlansHere: Story = {
  render: () => <TeamsView page={page} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Night Owls" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    const plans = dialog.getByRole("checkbox", { name: "It plans on the platform" });
    await expect(plans).not.toBeChecked();
    await userEvent.click(plans);
    await expect(plans).toHaveAccessibleDescription(/^It has a sprint page here, with a goal, roles, standup notes and a retro\. Nothing on it is from GitHub/);
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([[expect.any(String), expect.objectContaining({ partners: ["tomas"], plansHere: true })]]));
  },
};

/** It's off until someone turns it on. A partner's team can't have it, and the box says so. */
export const GivesPlanningBoard: Story = {
  render: () => <TeamsView page={{ ...page, teams: [{ ...owls, partners: [], plansHere: true }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Night Owls" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    const box = dialog.getByRole("checkbox", { name: "It has the Planning board" });
    await expect(box).not.toBeChecked();
    await userEvent.click(box);
    await userEvent.click(dialog.getByRole("checkbox", { name: "Tomas Reyes" }));
    await expect(box).toBeDisabled();
    await expect(box).not.toBeChecked();
    await expect(box).toHaveAccessibleDescription("A team with an EPL partner can't have it.");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Tomas Reyes" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "It plans on the platform" }));
    await expect(box).toBeChecked();
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([[expect.any(String), expect.objectContaining({ partners: [], brainstorms: true })]]));
  },
};

const drafted: TeamRow = { ...owls, id: "map", name: "Garden map", project: "", projectUrl: null, repoUrl: null, partners: [], plansHere: false, keys: [], from: { key: "choice:map", title: "Garden map", by: null, about: "A map of every community garden.", pitch: null, fresh: true, repoUrl: "https://github.com/example/garden-map", repoLabels: ["module: map"], partners: ["tomas", "left"] } };
/** A new team's form starts with what its choice says. Nothing of it is saved before they press Save. */
export const ADraftedTeam: Story = {
  render: () => <TeamsView page={{ ...page, teams: [drafted] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Friday 3:00 PM. No project yet")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Edit Garden map" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/A map of every community garden/)).toBeVisible());
    await expect(dialog.getByRole("combobox", { name: "What it's for" })).toHaveTextContent("Garden map");
    await expect(dialog.getByRole("checkbox", { name: "Tomas Reyes" })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "It plans on the platform" })).not.toBeChecked();
    await expect(sent()).toEqual([]);
    await userEvent.type(dialog.getByRole("textbox", { name: "Project, in a few words" }), " of the city");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams", expect.objectContaining({ id: "map", project: "Garden map of the city", repoUrl: "https://github.com/example/garden-map", repoLabels: ["module: map"], partners: ["tomas"], plansHere: false })]]));
  },
};

/** Someone saved it without a project or a partner, so the form doesn't bring them back. What the team was drafted for is still there to read. */
export const ADraftedTeamSavedEmpty: Story = {
  render: () => <TeamsView page={{ ...page, teams: [{ ...drafted, from: { ...drafted.from!, fresh: false } }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Garden map" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/A map of every community garden/)).toBeVisible());
    await expect(dialog.getByRole("textbox", { name: "Project, in a few words" })).toHaveValue("");
    await expect(dialog.getByRole("textbox", { name: "GitHub repo, if there is one" })).toHaveValue("");
    await expect(dialog.getByRole("checkbox", { name: "Tomas Reyes" })).not.toBeChecked();
    await expect(dialog.queryByText(/is filled in below/)).toBeNull();
  },
};

const onList = { by: null, about: "", pitch: null, repoUrl: "", repoLabels: [], partners: [], track: "WEB_DEV" } as const;
const choices: NonNullable<TeamsPage["choices"]> = [
  { ...onList, repoLabels: [], partners: [], key: "pitch:lunch", title: "Leftover lunch", by: "Ana Lima", pitch: { title: "Leftover lunch", problem: "My office throws food away after every meeting.", audience: "Anyone who works in a big building", canDo: ["Post what's left", "Claim a portion", "See what was saved"], solo: false, lookingFor: "" }, sectionId: "friday" },
  { ...onList, key: "choice:map", title: "Garden map", about: "A map of every community garden.", repoUrl: "https://github.com/example/garden-map", repoLabels: ["module: map"], partners: ["tomas"], sectionId: "friday" },
  { ...onList, repoLabels: [], partners: [], key: "choice:other", title: "Of another section", sectionId: "tuesday" },
];
/** A team that staff add by hand can be for a pitch or a choice too, so its fellows read what it's for. Another pick takes along what the first one filled in. */
export const PickingWhatATeamIsFor: Story = {
  render: () => <TeamsView page={{ ...page, choices, teams: [{ ...drafted, from: undefined, name: "Late Trains", plansHere: true }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Late Trains" }));
    const body = within(document.body);
    const dialog = within(await body.findByRole("dialog"));
    const project = dialog.getByRole("textbox", { name: "Project, in a few words" });
    await userEvent.click(dialog.getByRole("combobox", { name: "What it's for" }));
    // Only what's on the list of its own section.
    await waitFor(() => expect(body.getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["Nothing on the list", "Leftover lunch, pitched by Ana Lima", "Garden map"]));
    await userEvent.click(body.getByRole("option", { name: "Garden map" }));
    await waitFor(() => expect(project).toHaveValue("Garden map"));
    // The rest of the form is back once the list has closed.
    await expect(await dialog.findByRole("checkbox", { name: "Tomas Reyes" })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "It plans on the platform" })).not.toBeChecked();
    await userEvent.click(dialog.getByRole("combobox", { name: "What it's for" }));
    await userEvent.click(await body.findByRole("option", { name: "Leftover lunch, pitched by Ana Lima" }));
    await waitFor(() => expect(project).toHaveValue("Leftover lunch"));
    await expect(dialog.getByText("My office throws food away after every meeting.")).toBeVisible();
    await expect(await dialog.findByRole("textbox", { name: "GitHub repo, if there is one" })).toHaveValue("");
    await expect(dialog.getByRole("checkbox", { name: "Tomas Reyes" })).not.toBeChecked();
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams", expect.objectContaining({ madeFor: "pitch:lunch", name: "Late Trains", project: "Leftover lunch", repoUrl: "", partners: [], plansHere: true })]]));
  },
};

/** The team had the same repo, label and partner before anyone picked something. They're still there after picking nothing. */
export const PickingNothingKeepsWhatIsSaved: Story = {
  render: () => <TeamsView page={{ ...page, choices, teams: [{ ...drafted, from: undefined, name: "Late Trains", project: "Garden map", repoUrl: "https://github.com/example/garden-map", repoLabels: ["module: map"], partners: [{ id: "tomas", name: "Tomas Reyes" }], plansHere: true }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Late Trains" }));
    const body = within(document.body);
    const dialog = within(await body.findByRole("dialog"));
    const pickFor = async (name: string) => {
      await userEvent.click(dialog.getByRole("combobox", { name: "What it's for" }));
      await userEvent.click(await body.findByRole("option", { name }));
      await waitFor(() => expect(dialog.getByRole("combobox", { name: "What it's for" })).toHaveTextContent(name));
    };
    await pickFor("Garden map");
    await pickFor("Nothing on the list");
    await expect(dialog.getByRole("textbox", { name: "GitHub repo, if there is one" })).toHaveValue("https://github.com/example/garden-map");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams", expect.objectContaining({ madeFor: null, project: "Garden map", repoUrl: "https://github.com/example/garden-map", repoLabels: ["module: map"], partners: ["tomas"], plansHere: true })]]));
  },
};

/** Someone picked a choice and then changed its partners and its planning. Picking nothing takes back only what they left alone. */
export const PickingNothingKeepsWhatTheyChanged: Story = {
  render: () => <TeamsView page={{ ...page, choices, teams: [{ ...drafted, from: undefined, name: "Late Trains", project: "", repoUrl: null, repoLabels: [], partners: [{ id: "tomas", name: "Tomas Reyes" }, { id: "ivy", name: "Ivy Chen" }], plansHere: true }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Late Trains" }));
    const body = within(document.body);
    const dialog = within(await body.findByRole("dialog"));
    const pickFor = async (name: string) => {
      await userEvent.click(dialog.getByRole("combobox", { name: "What it's for" }));
      await userEvent.click(await body.findByRole("option", { name }));
      await waitFor(() => expect(dialog.getByRole("combobox", { name: "What it's for" })).toHaveTextContent(name));
    };
    await pickFor("Garden map");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Ivy Chen" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "It plans on the platform" }));
    await pickFor("Nothing on the list");
    await expect(dialog.getByRole("checkbox", { name: "Tomas Reyes" })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "Ivy Chen" })).not.toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "It plans on the platform" })).not.toBeChecked();
    await expect(dialog.getByRole("textbox", { name: "Project, in a few words" })).toHaveValue("");
  },
};

/** The track changes after a pick, so nothing of the first track's choice is in the form anymore. */
export const AnotherTrackAfterAPick: Story = {
  render: () => <TeamsView page={{ ...page, mine: ["WEB_DEV", "DATA_SCIENCE"], choices }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Add a team" }));
    const body = within(document.body);
    const dialog = within(await body.findByRole("dialog"));
    const choose = async (box: string, name: string) => {
      await userEvent.click(dialog.getByRole("combobox", { name: box }));
      await userEvent.click(await body.findByRole("option", { name }));
      await waitFor(() => expect(dialog.getByRole("combobox", { name: box })).toHaveTextContent(name));
    };
    await choose("Track", "Web dev");
    await choose("What it's for", "Garden map");
    await expect(dialog.getByRole("textbox", { name: "GitHub repo, if there is one" })).toHaveValue("https://github.com/example/garden-map");
    await choose("Track", "Data science");
    for (const name of ["Name", "Project, in a few words", "GitHub repo, if there is one"]) await expect(dialog.getByRole("textbox", { name })).toHaveValue("");
    await expect(dialog.getByRole("checkbox", { name: "Tomas Reyes" })).not.toBeChecked();
  },
};

/** What teams still need is on top, for whoever may change them. A partner's team can have its code somewhere else. */
export const TeamsThatNeedSomething: Story = {
  render: () => <TeamsView page={{ ...page, teams: [{ ...owls, repoUrl: null }, drafted, { ...drafted, id: "lunch", name: "Leftover lunch", project: "Leftover lunch" }, { ...trains, members: [on("ben", "Ben Cole")] }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    const needs = within(within(canvasElement).getByRole("region", { name: "Teams that need something" }));
    await expect(needs.getByText(/^No project yet:/).parentElement).toHaveTextContent("No project yet: Garden map");
    await expect(needs.getByText(/^No repo yet:/).parentElement).toHaveTextContent("No repo yet: Garden map, Leftover lunch");
    await expect(needs.getAllByRole("link", { name: "Garden map" })[0]).toHaveAttribute("href", "#team-map");
  },
};

export const AddATeam: Story = {
  render: () => <TeamsView page={{ ...page, teams: [], mine: ["WEB_DEV", "DATA_SCIENCE"] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("There are no teams in spring yet.")).toBeVisible();
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Add a team" }));
    const screen = within(document.body);
    const form = within(await screen.findByRole("dialog"));
    await userEvent.type(form.getByRole("textbox", { name: "Link to the project, if there is one" }), "http://foxes.example.com");
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await expect(form.getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription("Give it a name.");
    await expect(form.getByRole("combobox", { name: "Track" })).toHaveAccessibleDescription("Pick a track.");
    await expect(form.getByRole("textbox", { name: "Link to the project, if there is one" })).toHaveAccessibleDescription("That has to be an address that starts with https://.");
    const repo = form.getByRole("textbox", { name: "GitHub repo, if there is one" });
    await userEvent.type(repo, "https://github.com/example-foxes");
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await expect(repo).toHaveAccessibleDescription("That has to be the address of one repo, like https://github.com/owner/name.");
    await userEvent.type(repo, "/den.git");
    await userEvent.type(form.getByRole("textbox", { name: "Name" }), "Foxes");
    await userEvent.clear(form.getByRole("textbox", { name: "Link to the project, if there is one" }));
    await userEvent.click(form.getByRole("combobox", { name: "Track" }));
    await userEvent.click(await screen.findByRole("option", { name: "Data science" }));
    await userEvent.click(await form.findByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams", { id: null, cohortId: "c12", term: "SPRING", track: "DATA_SCIENCE", name: "Foxes", sectionId: null, noProject: false, project: "", projectUrl: "", repoUrl: "https://github.com/example-foxes/den", repoLabels: [], partners: [], plansHere: true, brainstorms: false }]]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

/** A team for fellows who do interview prep instead. Nothing about a project is asked, and the name can wait. */
export const WithoutAProject: Story = {
  render: () => <TeamsView page={{ ...page, teams: [owls, { ...trains, id: "un", name: "Unassigned", track: "WEB_DEV", noProject: true, keys: [], may: ["generate"] }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("article", { name: "Unassigned" })).getByText("No section. No project, for interview prep")).toBeVisible();
    await expect(canvas.getByText("This team has no project, so it can't get a new key.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Change models of Unassigned" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Edit Night Owls" }));
    const form = within(await within(document.body).findByRole("dialog"));
    const box = form.getByRole("checkbox", { name: "It has no project" });
    await expect(box).not.toHaveAccessibleDescription(/CTP keys/);
    await userEvent.click(box);
    await expect(box).toHaveAccessibleDescription(/Saving this takes its project, its links and its EPL partners off\. It keeps the CTP keys it has, and can't get new ones\.$/);
    await expect(form.queryByRole("textbox", { name: /project/ })).toBeNull();
    await userEvent.clear(form.getByRole("textbox", { name: "Name" }));
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams", { id: "owls", cohortId: "c12", term: "SPRING", track: "WEB_DEV", name: "", sectionId: "friday", noProject: true, project: "", projectUrl: "", repoUrl: "", repoLabels: [], partners: [], plansHere: false, brainstorms: false }]]));
  },
};

/** What the platform keeps of a repo goes for every team on it, so staff read that before they save. */
export const APartnerOnASharedRepo: Story = {
  render: () => <TeamsView page={{ ...page, teams: [{ ...owls, partners: [] }, { ...trains, repoUrl: owls.repoUrl }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Night Owls" }));
    const form = within(await within(document.body).findByRole("dialog"));
    await expect(form.queryByText(/^Other teams share this repo/)).toBeNull();
    await userEvent.click(form.getByRole("checkbox", { name: "Ivy Chen" }));
    await waitFor(() => expect(form.getByText(/^Other teams share this repo.* for every team that shares it/)).toBeVisible());
    const repo = form.getByRole("textbox", { name: "GitHub repo, if there is one" });
    await userEvent.type(repo, "-2");
    await expect(form.queryByText(/^Other teams share this repo/)).toBeNull();
    // Labels say that teams share it, also when the others aren't on this page.
    await userEvent.type(form.getByRole("textbox", { name: "Its labels, if teams share that repo" }), "module: admin");
    await waitFor(() => expect(form.getByText(/^Other teams share this repo/)).toBeVisible());
  },
};

/** Staff link a team to partners of its cohort, and read what those will see before they save. */
export const LinkAPartner: Story = {
  render: () => <TeamsView page={page} actor={actor} />,
  play: async ({ canvasElement }) => {
    const team = within(within(canvasElement).getByRole("article", { name: "Night Owls" }));
    await expect(team.getByText("EPL partner: Tomas Reyes")).toBeVisible();
    await expect(team.getByRole("link", { name: "See the code on GitHub of Night Owls, in a new tab" })).toHaveAttribute("href", "https://github.com/example-night-owls/study-map");
    await userEvent.click(team.getByRole("button", { name: "Edit Night Owls" }));
    const form = within(await within(document.body).findByRole("dialog"));
    const partners = form.getByRole("group", { name: "EPL partners who see it" });
    await expect(partners).toHaveAccessibleDescription(/^They see the team's name, its project with its links, and the names of who's on it now, with the pictures and profiles that members can open, until the cohort is over\. No homework/);
    await expect(within(partners).getByRole("checkbox", { name: "Tomas Reyes" })).toBeChecked();
    await userEvent.click(within(partners).getByRole("checkbox", { name: "Tomas Reyes" }));
    await userEvent.click(within(partners).getByRole("checkbox", { name: "Ivy Chen" }));
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams", expect.objectContaining({ id: "owls", partners: ["ivy"] })]]));
  },
};

/** More than five gets a note, and can still grow. */
export const BigTeam: Story = {
  render: () => <TeamsView page={{ ...page, teams: [{ ...owls, keys: [], before: [], members: ["Ana", "Ben", "Cy", "Di", "Eli", "Fay"].map((name) => on(name, name)) }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("6 people are on this team. Most have up to 5.")).toBeVisible();
    await expect(within(canvasElement).getByRole("combobox", { name: "Add a fellow to Night Owls" })).toBeVisible();
  },
};

/** An instructor changes the teams of what they teach, and doesn't see which key a team has. */
export const ForAnInstructor: Story = {
  parameters: { pathname: "/teaching/teams" },
  render: () => <TaughtTeamsView pages={[{ ...page, teams: [{ ...owls, keys: [{ routerId: null, environment: "PRODUCTION", stopped: "is paused", partner: false }] }] }]} />,
  play: async ({ canvasElement }) => {
    const team = within(within(canvasElement).getByRole("article", { name: "Night Owls" }));
    await expect(team.getByText("Production: a key that is paused")).toBeVisible();
    await expect(team.getByText("Only staff change a key.")).toBeVisible();
    await expect(team.queryByRole("link", { name: /on Keys/ })).toBeNull();
    await expect(team.getByRole("button", { name: "Take off Ana Lima" })).toBeVisible();
  },
};

const plain = (id: string, name: string): TeamRow => ({ ...owls, id, name, partners: [], keys: [], before: [], members: [], repoUrl: null });
const [larks, boats, makers] = [plain("larks", "Day Larks"), plain("boats", "Paper Boats"), plain("makers", "Badge Makers")];
const campus = { id: "campus", kind: "APP" as const, name: "Quiet Campus", about: "A map of quiet places, with the noise that phones measure there.", teams: [larks, boats].map(({ id, name, track }) => ({ id, name, track })), off: false, mine: true };

/** What the teams will see of each other is there before anything is saved. */
export const ConnectTeams: Story = {
  render: () => <TeamsView page={{ ...page, teams: [owls, larks, boats, makers], shared: [{ ...campus, teams: campus.teams.slice(0, 1) }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Connect teams" }));
    const dialog = within(await within(document.body).findByRole("dialog", { name: "Connect teams" }));
    await waitFor(() => expect(dialog.getByText(/^Each other's names and projects, a link to each repo, and its open pull requests/)).toBeVisible());
    await expect(dialog.getByRole("checkbox", { name: "Day Larks (in Quiet Campus already)" })).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("Name"), "CTP Platform");
    await userEvent.type(dialog.getByLabelText("What they build, in one line"), "One platform");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Paper Boats" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByText("Pick at least two teams.")).toBeVisible();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Night Owls (EPL: Tomas Reyes)" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByText("A team with an EPL partner can only be connected with teams of the same partner.")).toBeVisible();
    await expect(sent()).toEqual([]);
    await userEvent.click(dialog.getByRole("checkbox", { name: "Night Owls (EPL: Tomas Reyes)" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Badge Makers" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams/shared", { id: null, cohortId: "c12", term: "SPRING", kind: "APP", name: "CTP Platform", about: "One platform", teams: ["boats", "makers"] }]]));
  },
};

/** A team that's in an app can still help another one. What they'll see changes with the kind. */
export const ConnectTeamsToHelp: Story = {
  render: () => <TeamsView page={{ ...page, teams: [larks, boats, makers], shared: [campus] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Connect teams" }));
    const dialog = within(await within(document.body).findByRole("dialog", { name: "Connect teams" }));
    await waitFor(() => expect(dialog.getByText(/a timeline of each team's features/)).toBeVisible());
    await userEvent.click(dialog.getByRole("combobox", { name: "What connects them" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "Help each other" }));
    await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
    await waitFor(() => expect(dialog.getByText(/They don't get a timeline/)).toBeVisible());
    await userEvent.type(dialog.getByLabelText("Name"), "Review buddies");
    await userEvent.type(dialog.getByLabelText("How they help each other, in one line"), "They review each other's work");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Day Larks" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Badge Makers" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams/shared", { id: null, cohortId: "c12", term: "SPRING", kind: "HELP", name: "Review buddies", about: "They review each other's work", teams: ["larks", "makers"] }]]));
  },
};

/** The change says which teams were there, so it can't undo what someone else did in the meantime. */
export const EditASharedProject: Story = {
  tags: ["!design-system"],
  render: () => <TeamsView page={{ ...page, teams: [larks, boats, makers], shared: [campus] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit Quiet Campus" }));
    const dialog = within(await within(document.body).findByRole("dialog", { name: "Edit Quiet Campus" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Badge Makers" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    await expect(sent()[0]).toEqual(["/api/admin/teams/shared", expect.objectContaining({ id: "campus", was: ["larks", "boats"], teams: expect.arrayContaining(["larks", "boats", "makers"]) })]);
  },
};

export const SharedProjects: Story = {
  render: () => <TeamsView page={{ ...page, teams: [larks, boats, makers], shared: [campus, { ...campus, id: "old", name: "Old Map", teams: [], mine: true }, { ...campus, id: "both", kind: "HELP", name: "Two Tracks", mine: false, off: true }] }} actor={actor} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("Same app: Quiet Campus")).toHaveLength(2);
    await expect(canvas.getAllByText("Help each other: Two Tracks")).toHaveLength(2);
    // Nothing to stop, and one that isn't theirs to change.
    await expect(canvas.queryByRole("button", { name: "Stop sharing Old Map" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Edit Two Tracks" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Stop sharing Quiet Campus" }));
    const ask = within(await within(document.body).findByRole("dialog", { name: "Stop sharing Quiet Campus?" }));
    await userEvent.click(ask.getByRole("button", { name: "Stop sharing" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams/shared", { id: "campus", cohortId: "c12", term: "SPRING", kind: "APP", name: "Quiet Campus", about: campus.about, teams: [], stop: true }]]));
  },
};
