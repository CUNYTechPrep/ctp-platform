// The browser's side of Cloudflare Turnstile, which checks that a person is asking
// for a sign-in link. The server's side is Better Auth's captcha plugin (create-auth.ts).

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** Long enough to answer a question that Turnstile asks. */
const WAIT_MS = 60_000;

type Options = { sitekey: string; appearance: "interaction-only"; size: "flexible"; callback: (token: string) => void; "expired-callback": () => void; "error-callback": () => boolean };
export type Turnstile = { render: (element: HTMLElement, options: Options) => string; reset: (widgetId: string) => void; remove: (widgetId: string) => void };

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      // So a later try can load it again.
      loading = null;
      script.remove();
      reject(new Error("turnstile did not load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export type HumanCheck = { /** A token for one request, or null when the check didn't work. Waits while someone is still answering. */ token: () => Promise<string | null>; stop: () => void };

/** Puts the check in an element. It shows nothing unless Turnstile has something to ask. */
export function startHumanCheck(element: HTMLElement, sitekey: string): HumanCheck {
  let ready: string | null = null;
  let widget: string | null = null;
  let failed = false;
  let stopped = false;
  let waiting: ((token: string | null) => void) | null = null;

  const answer = (token: string | null) => {
    if (!waiting) return false;
    waiting(token);
    waiting = null;
    return true;
  };
  const start = () => {
    failed = false;
    return loadScript().then(
      () => {
        if (stopped || widget !== null || !window.turnstile) return;
        widget = window.turnstile.render(element, {
          sitekey,
          appearance: "interaction-only",
          size: "flexible",
          callback: (token) => {
            failed = false;
            if (!answer(token)) ready = token;
            else renew();
          },
          "expired-callback": () => void (ready = null),
          "error-callback": () => {
            failed = true;
            answer(null);
            return true;
          },
        });
      },
      () => {
        failed = true;
        answer(null);
      },
    );
  };
  // A token works once, so the next request needs a new one.
  const renew = () => {
    if (widget !== null) window.turnstile?.reset(widget);
  };
  void start();

  return {
    async token() {
      if (ready) {
        const token = ready;
        ready = null;
        renew();
        return token;
      }
      if (failed) {
        failed = false;
        if (widget === null) void start();
        else renew();
      }
      return new Promise((resolve) => {
        const timer = setTimeout(() => answer(null), WAIT_MS);
        waiting = (token) => {
          clearTimeout(timer);
          resolve(token);
        };
      });
    },
    stop() {
      stopped = true;
      answer(null);
      if (widget !== null) window.turnstile?.remove(widget);
    },
  };
}
