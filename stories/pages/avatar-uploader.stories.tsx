import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { AvatarUploader } from "../../app/me/profile/avatar-uploader";
import { AVATAR_MAX_BYTES } from "../../lib/avatars/validate";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";

// A complete 1x1 PNG, so the browser can decode the preview. (The signature alone is not an image.)
const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="),
  (char) => char.charCodeAt(0),
);
const picture = () => new File([PNG], "ada.png", { type: "image/png" });

const upload = createFetchStub(() => jsonResponse({ avatarUrl: "/api/avatars/0b1c2d3e-0000-4000-8000-000000000000.png" }));

const meta = {
  title: "Pages/Profile picture",
  component: AvatarUploader,
  args: { name: "Maya Okafor", currentUrl: null },
  parameters: { pathname: "/me/profile" },
  beforeEach: upload.install,
} satisfies Meta<typeof AvatarUploader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoPicture: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("PNG, JPEG or WebP, up to 2 MB.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Upload" })).toBeDisabled();
    await expect(canvas.queryByRole("button", { name: "Remove picture" })).toBeNull();
  },
};

export const CurrentPicture: Story = {
  args: { currentUrl: "/api/avatars/0b1c2d3e-0000-4000-8000-000000000000.png" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Remove picture" })).toBeEnabled();
  },
};

export const PickedPreview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.upload(canvas.getByLabelText("Choose image"), picture());
    await expect(await canvas.findByText("Preview. Upload to save it.")).toBeVisible();
    // The avatar renders its image only once it has loaded, so the preview <img> must decode.
    const preview = await waitFor(() => {
      const img = canvasElement.querySelector<HTMLImageElement>('img[src^="blob:"]');
      if (!img) throw new Error("preview image was not rendered");
      return img;
    });
    await waitFor(() => expect(preview.complete && preview.naturalWidth > 0).toBe(true));
    await expect(canvas.getByText("ada.png")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Upload" })).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(canvas.queryByText("ada.png")).toBeNull();
  },
};

export const RejectsOtherFileTypes: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const text = new File(["hello"], "notes.txt", { type: "text/plain" });
    await userEvent.setup({ applyAccept: false }).upload(canvas.getByLabelText("Choose image"), text);
    await expect(await canvas.findByText("Choose a PNG, JPEG or WebP image.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Upload" })).toBeDisabled();
  },
};

export const RejectsLargeFiles: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const big = new File([new Uint8Array(AVATAR_MAX_BYTES + 1)], "huge.png", { type: "image/png" });
    await userEvent.upload(canvas.getByLabelText("Choose image"), big);
    await expect(await canvas.findByText("The image is larger than 2 MB. Choose a smaller image.")).toBeVisible();
  },
};

export const Uploading: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    upload.spy.mockImplementation(() => new Promise<Response>(() => undefined));
    await userEvent.upload(canvas.getByLabelText("Choose image"), picture());
    await userEvent.click(await canvas.findByRole("button", { name: "Upload" }));
    await expect(await canvas.findByRole("button", { name: "Uploading..." })).toBeDisabled();
  },
};

export const UploadRefused: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    upload.spy.mockImplementation(async () => jsonResponse({ message: "The picture is not a real PNG, JPEG or WebP image." }, 422));
    await userEvent.upload(canvas.getByLabelText("Choose image"), picture());
    await userEvent.click(await canvas.findByRole("button", { name: "Upload" }));
    await expect(await canvas.findByText("The picture is not a real PNG, JPEG or WebP image.")).toBeVisible();
    await waitFor(() => expect(upload.spy).toHaveBeenCalledTimes(1));
  },
};
