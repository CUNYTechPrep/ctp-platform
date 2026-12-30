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
    await expect(canvas.getByText("PNG, JPEG or WebP. We make a large one smaller.")).toBeVisible();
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

/** A photo that lies on its side in the file, with a note that says how to turn it, and over 2 MB. */
async function largePhoto() {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1600, height: 1200 });
  const context = canvas.getContext("2d")!;
  context.fillStyle = "red";
  context.fillRect(0, 0, 800, 1200);
  context.fillStyle = "blue";
  context.fillRect(800, 0, 800, 1200);
  const jpeg = new Uint8Array(await (await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), "image/jpeg"))).arrayBuffer());
  // Orientation 6: turn it a quarter to the right.
  const turn = [0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
  return new File([jpeg.slice(0, 2), new Uint8Array(turn), jpeg.slice(2), new Uint8Array(AVATAR_MAX_BYTES)], "beach.photo.jpeg", { type: "image/jpeg" });
}

/** It's made smaller in the browser, and only that one is sent. */
export const LargePhoto: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.upload(canvas.getByLabelText("Choose image"), await largePhoto());
    // Making it smaller takes a moment on a busy computer.
    await expect(await canvas.findByText("beach.photo.jpg", {}, { timeout: 10_000 })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Upload" }));
    await waitFor(() => expect(upload.spy).toHaveBeenCalledTimes(1));
    const [, init] = upload.spy.mock.calls[0] as unknown as [string, RequestInit];
    const sent = (init.body as FormData).get("file") as File;
    await expect(sent.type).toBe("image/jpeg");
    await expect(sent.size).toBeLessThan(AVATAR_MAX_BYTES);
    const bitmap = await createImageBitmap(sent);
    await expect([bitmap.width, bitmap.height]).toEqual([768, 1024]);
    // Turned, so what was on the left is on top.
    const context = Object.assign(document.createElement("canvas"), { width: 768, height: 1024 }).getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const [red, , blue] = context.getImageData(384, 100, 1, 1).data;
    await expect(red).toBeGreaterThan(200);
    await expect(blue).toBeLessThan(60);
  },
};

export const CantBeMadeSmaller: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const big = new File([new Uint8Array(AVATAR_MAX_BYTES + 1)], "huge.png", { type: "image/png" });
    await userEvent.upload(canvas.getByLabelText("Choose image"), big);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Take a screenshot of it and choose that, or choose another picture.");
    await expect(canvas.getByRole("button", { name: "Upload" })).toBeDisabled();
    await expect(canvas.getByLabelText("Choose image")).toBeEnabled();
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
