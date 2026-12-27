import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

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

const meta = {
  title: "Pages/Directory",
  component: DirectoryView,
  args: {
    params: { q: "", page: 1 },
    cohorts,
    result: { rows: sample, total: sample.length, page: 1 },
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
    await expect(canvas.getByText("Showing 1 to 6 of 6 people")).toBeVisible();
    await expect(canvas.getByRole("list", { name: "People" }).children).toHaveLength(6);
    await expect(canvas.getByRole("link", { name: "Maya Okafor" })).toHaveAttribute("href", "/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11");
  },
};

export const FilteredResults: Story = {
  args: { params: { q: "maya", role: "FELLOW", page: 1 }, result: { rows: [sample[0]], total: 1, page: 1 }, from: 1, to: 1, filtered: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Showing 1 to 1 of 1 person")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Apply" })).toBeEnabled();
    await expect(canvas.getByRole("link", { name: "Clear" })).toHaveAttribute("href", "/directory");
  },
};

export const FilteredEmpty: Story = {
  args: { params: { q: "zzz", page: 1 }, result: { rows: [], total: 0, page: 1 }, pageCount: 1, from: 0, to: 0, filtered: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "No one matches these filters" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Show everyone" })).toHaveAttribute("href", "/directory");
  },
};

export const NoProfilesYet: Story = {
  args: { result: { rows: [], total: 0, page: 1 }, pageCount: 1, from: 0, to: 0, filtered: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "No profiles to show yet" })).toBeVisible();
  },
};

export const Paginated: Story = {
  args: {
    params: { q: "", page: 2 },
    result: { rows: sample.slice(0, 4), total: 52, page: 2 },
    pageCount: 3,
    from: 25,
    to: 48,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Page 2 of 3")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/directory");
    await expect(canvas.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/directory?page=3");
  },
};
