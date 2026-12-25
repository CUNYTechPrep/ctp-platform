import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { ProfileEditor } from "../../app/me/profile/profile-editor";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";

const initial = {
  name: "Maya Okafor",
  slug: "maya-okafor",
  headline: "Web development fellow",
  bio: "Building accessible web apps.",
  pronouns: "she/her",
  location: "Queens, NY",
  websiteUrl: "",
  linkedinUrl: "",
  githubUrl: "https://github.com/maya-okafor",
  skills: ["TypeScript", "React"],
  visibility: "PLATFORM" as const,
};

// The editor saves with fetch (PUT /api/me/profile). The stub answers for the save.
const updatedAt = "2026-01-15T12:00:00.000Z";
const save = createFetchStub(() => jsonResponse({ profile: { slug: "maya-okafor", updatedAt } }));

const meta = {
  title: "Pages/Profile editor",
  component: ProfileEditor,
  args: { initial, updatedAt },
  parameters: { pathname: "/me/profile" },
  beforeEach: save.install,
} satisfies Meta<typeof ProfileEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Headline")).toHaveValue("Web development fellow");
    await expect(canvas.getByRole("button", { name: "Save profile" })).toBeEnabled();
  },
};

// A bad link is caught on the field, the fix is accepted, and the save sends the corrected values.
export const ValidationThenSave: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const website = canvas.getByLabelText("Website");
    await userEvent.type(website, "javascript:alert(1)");
    await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));
    await expect(await canvas.findByText("Website must start with http:// or https://.")).toBeVisible();
    await expect(save.spy).not.toHaveBeenCalled();

    await userEvent.clear(website);
    await userEvent.type(website, "https://example.org");
    await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));

    await waitFor(() => expect(save.spy).toHaveBeenCalledTimes(1));
    const [url, init] = save.spy.mock.calls[0] as unknown as [string, RequestInit];
    await expect(url).toBe("/api/me/profile");
    await expect(init.method).toBe("PUT");
    const body = JSON.parse(String(init.body));
    await expect(body).toMatchObject({
      slug: "maya-okafor",
      headline: "Web development fellow",
      websiteUrl: "https://example.org",
      skills: ["TypeScript", "React"],
      visibility: "PLATFORM",
      expectedUpdatedAt: updatedAt,
    });
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
  },
};

// A server field error (the address is taken) appears on that field.
export const ServerRejectsAddress: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    save.spy.mockImplementation(async () =>
      jsonResponse({ message: "Some details need changing.", fieldErrors: { slug: "That public address is already taken." } }, 422),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));
    await expect(await canvas.findByText("That public address is already taken.")).toBeVisible();
  },
};

/** Someone who signed in by email. They can't save without a name. */
export const NoNameYet: Story = {
  args: { initial: { ...initial, name: "", slug: "member-3f9a1c2e", headline: "", bio: "", pronouns: "", location: "", githubUrl: "", skills: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));
    await expect(await canvas.findByText("Add your name, so people know who you are.")).toBeVisible();
    await expect(save.spy).not.toHaveBeenCalled();
    await userEvent.type(canvas.getByLabelText("Name"), "Maya Okafor");
    await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(save.spy).toHaveBeenCalledTimes(1));
    const [, init] = save.spy.mock.calls[0] as unknown as [string, RequestInit];
    await expect(JSON.parse(String(init.body))).toMatchObject({ name: "Maya Okafor" });
  },
};

export const SkillLimit: Story = {
  args: { initial: { ...initial, skills: ["TypeScript", "React", "SQL", "Git", "Testing", "Design"] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByPlaceholderText("Type a skill and press Enter")).toBeVisible();
  },
};
