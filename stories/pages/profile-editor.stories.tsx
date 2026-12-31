import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { ProfileIntro } from "../../app/me/profile/intro";
import { ProfileEditor } from "../../app/me/profile/profile-editor";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";

const initial = {
  name: "Maya Okafor",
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
const save = createFetchStub(() => jsonResponse({ profile: { updatedAt } }));

const meta = {
  title: "Pages/Profile editor",
  component: ProfileEditor,
  args: { initial, publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", updatedAt },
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
    // The address is random, and nobody picks it.
    await expect(canvas.queryByLabelText("Public address")).toBeNull();
    await expect(canvas.getByRole("link", { name: "View your profile" })).toHaveAttribute("href", "/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11");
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
      headline: "Web development fellow",
      websiteUrl: "https://example.org",
      skills: ["TypeScript", "React"],
      visibility: "PLATFORM",
      expectedUpdatedAt: updatedAt,
    });
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
  },
};

// A server field error appears on that field.
export const ServerRejectsAField: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    save.spy.mockImplementation(async () => jsonResponse({ message: "Some details need changing.", fieldErrors: { headline: "That headline is too long." } }, 422));
    await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));
    await expect(await canvas.findByText("That headline is too long.")).toBeVisible();
  },
};

/** Someone who signed in by email. They can't save without a name. */
export const NoNameYet: Story = {
  args: { initial: { ...initial, name: "", headline: "", bio: "", pronouns: "", location: "", githubUrl: "", skills: [] } },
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

const LATER = "2026-01-15T12:05:00.000Z";
const versionSent = () => JSON.parse(String((save.spy.mock.calls[0] as unknown as [string, RequestInit])[1].body)).expectedUpdatedAt;
/** The page loads again after a picture change, and after anything else that was saved meanwhile. */
function Refreshed({ meanwhile = {}, ...props }: Parameters<typeof ProfileEditor>[0] & { meanwhile?: Partial<typeof initial> }) {
  const [again, setAgain] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAgain(true)}>Load the page again</button>
      <ProfileEditor {...props} {...(again && { initial: { ...props.initial, ...meanwhile }, updatedAt: LATER })} />
    </>
  );
}

/** Only the picture changed, so what they typed can still be saved. */
export const PictureWhileEditing: Story = {
  tags: ["!design-system"],
  render: (args) => <Refreshed {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Location"), " 11101");
    await userEvent.click(canvas.getByRole("button", { name: "Load the page again" }));
    await expect(canvas.getByLabelText("Location")).toHaveValue("Queens, NY 11101");
    await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(save.spy).toHaveBeenCalledTimes(1));
    await expect(versionSent()).toBe(LATER);
  },
};

/** The details changed in another tab too, so the save still names the old version and the server refuses it. */
export const DetailsChangedWhileEditing: Story = {
  tags: ["!design-system"],
  render: (args) => <Refreshed {...args} meanwhile={{ headline: "Saved in another tab" }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Location"), " 11101");
    await userEvent.click(canvas.getByRole("button", { name: "Load the page again" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(save.spy).toHaveBeenCalledTimes(1));
    await expect(versionSent()).toBe(updatedAt);
  },
};

/** A link asks first while something isn't saved, and not before or after that. */
export const LeavingWithoutSaving: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    const stay = (event: MouseEvent) => event.preventDefault();
    document.addEventListener("click", stay);
    try {
      const canvas = within(canvasElement);
      const link = canvas.getByRole("link", { name: "View your profile" });
      await userEvent.click(link);
      await expect(ask).not.toHaveBeenCalled();
      await userEvent.type(canvas.getByLabelText("Headline"), "!");
      await userEvent.click(link);
      await expect(ask).toHaveBeenCalledTimes(1);
      await expect(canvas.getByLabelText("Headline")).toHaveValue("Web development fellow!");
      document.removeEventListener("click", stay);
      await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));
      await waitFor(() => expect(canvas.getByRole("button", { name: "Save profile" })).toBeEnabled());
      await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
      document.addEventListener("click", stay);
      await userEvent.click(link);
      await expect(ask).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("click", stay);
    }
  },
};

/** The longest choice wraps on a phone, so the form is never wider than the screen. */
export const PublicOnAPhone: Story = {
  tags: ["!design-system"],
  args: { initial: { ...initial, visibility: "PUBLIC" } },
  decorators: [(Story) => <div className="w-[310px]"><Story /></div>],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const picker = canvas.getByRole("combobox", { name: "Who can see your profile" });
    await expect(picker).toHaveTextContent("Public: anyone, including visitors who are not signed in");
    for (const part of [picker, canvas.getByLabelText("Name")]) await expect(part.getBoundingClientRect().width).toBeLessThanOrEqual(310);
  },
};

/** Someone with badges, and someone without, like an EPL partner. */
export const Intro: Story = {
  tags: ["!design-system"],
  render: () => (
    <>
      <p data-testid="with"><ProfileIntro badges /></p>
      <p data-testid="without"><ProfileIntro badges={false} /></p>
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("with")).toHaveTextContent("Pick which badges it shows on Advancement.");
    await expect(canvas.getByRole("link", { name: "Advancement" })).toHaveAttribute("href", "/me/advancement/badges#on-your-profile");
    await expect(canvas.getByTestId("without")).toHaveTextContent(/^What the platform shows about you, and how you sign in\. Visibility decides who can see your profile\.$/);
  },
};
