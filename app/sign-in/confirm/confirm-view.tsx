"use client";

import { useRef } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { SIGN_IN_LINK_ACTION, type SignInLink } from "@/lib/auth/sign-in-link";

/** A second press this soon is a double click. Later, they may have come back to try again. */
const DOUBLE_CLICK_MS = 5_000;

// A plain form, so it also works before the page's scripts have loaded.
export function ConfirmView({ link }: { link: SignInLink }) {
  const pressedAt = useRef<number | null>(null);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Continue signing in" description="Your link is ready. It works once, so use it in the browser where you want to be signed in. Next you type a code from your authenticator app, or connect one the first time." />
      <form
        method="post"
        action={SIGN_IN_LINK_ACTION}
        onSubmit={(event) => {
          // The first press uses the link up. A second one would drop its answer and get "already used".
          if (pressedAt.current !== null && event.timeStamp - pressedAt.current < DOUBLE_CLICK_MS) event.preventDefault();
          else pressedAt.current = event.timeStamp;
        }}
      >
        {Object.entries(link).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {/* Not "Sign in", which is what the button at the top of the page says. That one asks for a new link. */}
        <Button type="submit" size="lg">
          Continue
        </Button>
      </form>
    </div>
  );
}
