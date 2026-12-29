import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { SignInView } from "../../app/sign-in/sign-in-view";
import { SAMPLE_PEOPLE } from "../../lib/auth/sample-people";
import { HUMAN_CHECK_MESSAGE, RATE_LIMIT_MESSAGE } from "../../lib/auth/messages";
import { keepLinkEmail } from "../../lib/auth/link-email";
import type { Turnstile } from "../../lib/auth/turnstile";
import { authClient } from "../../.storybook/mocks/auth-client";
import { routerMock } from "../../.storybook/mocks/next-navigation";

const meta = {
  title: "Pages/Sign in",
  component: SignInView,
  args: { next: "/", errorMessage: null },
  parameters: { pathname: "/sign-in" },
  // The page remembers the address for as long as the tab is open.
  beforeEach: () => keepLinkEmail(null),
} satisfies Meta<typeof SignInView>;

export default meta;
type Story = StoryObj<typeof meta>;

const GITHUB = { name: "Continue with GitHub" };
const EMAIL_FIELD = "Email address";
const SEND = { name: "Email me a sign-in link" };

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", GITHUB)).toBeEnabled();
    await expect(canvas.getByLabelText(EMAIL_FIELD)).toBeVisible();
    await expect(canvas.getByRole("button", SEND)).toBeEnabled();
  },
};

export const WithErrorFromLink: Story = {
  args: { errorMessage: RATE_LIMIT_MESSAGE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent(RATE_LIMIT_MESSAGE);
  },
};

/** What someone who runs the platform themselves sees on top. */
export const OnYourOwnComputer: Story = {
  args: { next: "/homework", samples: SAMPLE_PEOPLE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fellow = canvas.getByRole("button", { name: /Maya Okafor/ });
    await expect(fellow).toHaveAttribute("value", "maya.okafor@example.com");
    await expect(fellow.closest("form")).toHaveFormValues({ next: "/homework" });
  },
};

/** What / shows whoever isn't signed in. */
export const AtTheStart: Story = {
  args: { title: "CTP Engineering Platform" },
  parameters: { pathname: "/" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "CTP Engineering Platform" })).toBeVisible();
    await expect(canvas.getByRole("button", GITHUB)).toBeEnabled();
    await expect(canvas.queryByText("Roles")).toBeNull();
  },
};

// Email path: validation first, then a request, then the check-email page.
export const EmailInvalidThenFixed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByLabelText(EMAIL_FIELD);
    await userEvent.type(input, "not-an-email");
    await userEvent.click(canvas.getByRole("button", SEND));
    await expect(canvas.getByText("Enter an email address, for example name@example.org.")).toBeVisible();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(authClient.signIn.magicLink).not.toHaveBeenCalled();

    await userEvent.clear(input);
    await userEvent.type(input, "ada@example.org");
    await userEvent.click(canvas.getByRole("button", SEND));
    await waitFor(() => expect(authClient.signIn.magicLink).toHaveBeenCalledWith({
      email: "ada@example.org",
      callbackURL: "/",
      errorCallbackURL: "/sign-in?next=%2F",
    }));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/sign-in/check-email?next=%2F"));
  },
};

/** Stands in for Cloudflare's script. The check passes, or fails, as soon as the page asks for it. */
const withTurnstile = (passes: boolean) => () => {
  let options: Parameters<Turnstile["render"]>[1] | undefined;
  const run = () => void setTimeout(() => (passes ? options?.callback("made-up-token") : options?.["error-callback"]()));
  window.turnstile = { render: (_, given) => ((options = given), run(), "widget"), reset: run, remove: () => undefined };
  return () => void delete window.turnstile;
};

/** With Turnstile's keys set, each request takes a token along. */
export const EmailWithCheck: Story = {
  args: { turnstileSiteKey: "made-up-site-key" },
  beforeEach: withTurnstile(true),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText(EMAIL_FIELD), "ada@example.org");
    await userEvent.click(canvas.getByRole("button", SEND));
    await waitFor(() => expect(authClient.signIn.magicLink).toHaveBeenCalledWith(expect.objectContaining({ fetchOptions: { headers: { "x-captcha-response": "made-up-token" } } })));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/sign-in/check-email?next=%2F"));
  },
};

export const EmailCheckFailed: Story = {
  args: { turnstileSiteKey: "made-up-site-key" },
  beforeEach: withTurnstile(false),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText(EMAIL_FIELD), "ada@example.org");
    await userEvent.click(canvas.getByRole("button", SEND));
    await expect(await canvas.findByText(HUMAN_CHECK_MESSAGE)).toBeVisible();
    await expect(authClient.signIn.magicLink).not.toHaveBeenCalled();
    await expect(canvas.getByRole("button", SEND)).toBeEnabled();
  },
};

export const EmailRequestPending: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    authClient.signIn.magicLink.mockImplementationOnce(() => new Promise(() => undefined));
    await userEvent.type(canvas.getByLabelText(EMAIL_FIELD), "sam@example.org");
    await userEvent.click(canvas.getByRole("button", SEND));
    const pending = await canvas.findByRole("button", { name: "Sending your link…" });
    await expect(pending).toBeDisabled();
  },
};

export const EmailRequestRefused: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    authClient.signIn.magicLink.mockImplementationOnce(async () => ({ error: { message: RATE_LIMIT_MESSAGE } }));
    await userEvent.type(canvas.getByLabelText(EMAIL_FIELD), "sam@example.org");
    await userEvent.click(canvas.getByRole("button", SEND));
    await expect(await canvas.findByText(RATE_LIMIT_MESSAGE)).toBeVisible();
    await expect(routerMock.push).not.toHaveBeenCalled();
  },
};

export const GitHubPending: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", GITHUB));
    await expect(authClient.signIn.social).toHaveBeenCalledWith({
      provider: "github",
      callbackURL: "/",
      errorCallbackURL: "/sign-in?next=%2F",
    });
    await expect(await canvas.findByRole("button", { name: "Redirecting to GitHub…" })).toBeDisabled();
  },
};

export const GitHubFailed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    authClient.signIn.social.mockImplementationOnce(async () => ({ error: { message: "boom" } }));
    await userEvent.click(canvas.getByRole("button", GITHUB));
    await expect(await canvas.findByText("We could not complete that request. Try again.")).toBeVisible();
    await expect(canvas.getByRole("button", GITHUB)).toBeEnabled();
  },
};
