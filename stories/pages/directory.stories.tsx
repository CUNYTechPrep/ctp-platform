import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import type { ProfileCardData } from "../../components/ctp/profile-card";
import { DirectoryClosed, DirectoryView } from "../../app/directory/directory-view";
import type { Role } from "../../lib/roles";

const person = (name: string, role: Role, publicId: string, headline: string | null): ProfileCardData => ({
  publicId,
  headline,
  location: "Queens, NY",
  pronouns: null,
  avatarKey: null,
  skills: ["TypeScript", "SQL"],
  user: { name, roles: [role] },
});

const sample: ProfileCardData[] = [
  person("Maya Okafor", "FELLOW", "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", "Web development fellow"),
  person("Carlos Benitez", "MENTOR", "carlos-benitez", "Platform mentor"),
  person("Priya Raman", "ALUMNI", "priya-raman", "Data engineer, class of 2025"),
  person("Dev Patel", "STAFF", "dev-patel", null),
  person("Lena Brooks", "EPL_PARTNER", "lena-brooks", "Hiring manager"),
  person("Sam Wu", "FELLOW", "sam-wu", "Mobile fellow"),
];

const cohorts = [{ name: "C12", slug: "c12" }];

/** With pronouns, a second role, more skills than fit, and a long name. */
const full: ProfileCardData[] = [
  { ...person("Grace Kim", "ALUMNI", "grace-kim", "Front end engineer"), pronouns: "she/her", skills: ["React", "Design", "CSS", "Testing", "Maps", "Hiring"], user: { name: "Grace Kim", roles: ["ALUMNI", "MENTOR"] } },
  { ...person("Bartholomew Featherstonehaugh-Montgomery", "FELLOW", "bartholomew", "I like live data"), skills: ["TypeScript", "React", "SQL", "Redis", "Go"] },
  { ...person("Jordan Lee", "FELLOW", "jordan-lee", null), location: null, skills: [] },
];

const meta = {
  title: "Pages/Directory",
  component: DirectoryView,
  args: {
    params: { q: "", page: 1 },
    cohorts,
    result: { rows: sample, total: sample.length, everyone: sample.length, page: 1 },
    pageCount: 1,
    from: 1,
    to: sample.length,
    filtered: false,
  },
  parameters: { pathname: "/directory" },
} satisfies Meta<typeof DirectoryView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** For a fellow who was dropped. */
export const Closed: Story = {
  render: () => <DirectoryClosed />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "The directory isn't open to you right now" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Go to your dashboard" })).toHaveAttribute("href", "/me");
    await expect(canvas.queryByRole("textbox")).toBeNull();
  },
};

export const Results: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Who are you looking for?" })).toBeVisible();
    await expect(canvas.getByText("6 people you can see")).toBeVisible();
    await expect(canvas.getByText("1 to 6 of 6 people")).toBeVisible();
    // Nothing is picked, so there's nothing to clear and nothing was found yet.
    await expect(canvas.queryByRole("link", { name: "Clear" })).toBeNull();
    await expect(canvas.queryByText(/found$/)).toBeNull();
    await expect(canvas.queryByRole("navigation", { name: "Pagination" })).toBeNull();
    await expect(canvas.getByRole("list", { name: "People" }).children).toHaveLength(6);
    await expect(canvas.getByRole("link", { name: "Maya Okafor" })).toHaveAttribute("href", "/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11");
  },
};

/** Every box has a name, and they go in the order that people read them. */
export const ByKeyboard: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole("searchbox", { name: "Search by name" }).focus();
    await userEvent.keyboard("ana");
    await expect(canvas.getByRole("searchbox", { name: "Search by name" })).toHaveValue("ana");
    await userEvent.tab();
    await expect(canvas.getByRole("combobox", { name: "Role" })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole("combobox", { name: "Cohort" })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Search" })).toHaveFocus();
  },
};

/** Pronouns, a second role, and more skills than fit on a card. */
export const FullCards: Story = {
  args: { result: { rows: full, total: 3, everyone: 3, page: 1 }, to: 3 },
  play: async ({ canvasElement }) => {
    const [grace, long, jordan] = within(within(canvasElement).getByRole("list", { name: "People" })).getAllByRole("link").map((link) => within(link.closest("li")!));
    await expect(grace!.getByText("she/her · Queens, NY")).toBeVisible();
    await expect(grace!.getByText("Alumni")).toBeVisible();
    await expect(grace!.getByText("Mentor")).toBeVisible();
    await expect(grace!.getByText("+2 skills")).toBeVisible();
    await expect(grace!.queryByText("Maps")).toBeNull();
    await expect(long!.getByText("+1 skill")).toBeVisible();
    await expect(jordan!.queryByRole("list", { name: "Skills" })).toBeNull();
  },
};

export const FullCardsOnAPhone: Story = { ...FullCards, tags: ["!design-system"], globals: { viewport: { value: "mobile1" } } };

export const FilteredResults: Story = {
  args: { params: { q: "maya", role: "FELLOW", page: 1 }, result: { rows: [sample[0]!], total: 1, everyone: 84, page: 1 }, from: 1, to: 1, filtered: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The bar has everyone they can see, and the page how many fit.
    await expect(canvas.getByText("84 people you can see")).toBeVisible();
    await expect(canvas.getByText("1 person found")).toBeVisible();
    await expect(canvas.getByText("1 to 1 of 1 person")).toBeVisible();
    await expect(canvas.getByRole("searchbox", { name: "Search by name" })).toHaveValue("maya");
    await expect(canvas.getByRole("combobox", { name: "Role" })).toHaveValue("FELLOW");
    await expect(canvas.getByRole("button", { name: "Search" })).toBeEnabled();
    await expect(canvas.getByRole("link", { name: "Clear" })).toHaveAttribute("href", "/directory");
  },
};

export const FilteredEmpty: Story = {
  args: { params: { q: "zzz", page: 1 }, result: { rows: [], total: 0, everyone: 84, page: 1 }, pageCount: 1, from: 0, to: 0, filtered: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "No one matches these filters" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Show everyone" })).toHaveAttribute("href", "/directory");
  },
};

export const NoProfilesYet: Story = {
  args: { result: { rows: [], total: 0, everyone: 0, page: 1 }, pageCount: 1, from: 0, to: 0, filtered: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "No profiles to show yet" })).toBeVisible();
    await expect(canvas.queryByText(/you can see/)).toBeNull();
  },
};

export const Paginated: Story = {
  args: {
    params: { q: "", page: 2 },
    result: { rows: sample.slice(0, 4), total: 52, everyone: 52, page: 2 },
    pageCount: 3,
    from: 25,
    to: 48,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("25 to 48 of 52 people")).toBeVisible();
    await expect(canvas.getByText("Page 2 of 3")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/directory");
    await expect(canvas.getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/directory?page=3");
  },
};
