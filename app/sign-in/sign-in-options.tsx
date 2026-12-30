"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";
import { keepLinkEmail, linkEmail } from "@/lib/auth/link-email";
import { HUMAN_CHECK_MESSAGE, isHumanCheckCode } from "@/lib/auth/messages";
import { startHumanCheck, type HumanCheck } from "@/lib/auth/turnstile";

const emailSchema = z.email({ error: "Enter an email address, for example name@example.org." }).max(254, {
  error: "Enter an email address that is 254 characters or fewer.",
});

const GENERIC_ERROR = "We could not complete that request. Try again.";

// Two paths: GitHub for everyone but partners; an email link for
// partners, TAs, instructors, mentors and alumni. Both are for invited people only. The server applies the role policy (lib/auth/policy.ts), so
// these options only choose the method.
export function SignInOptions({ next, errorMessage, turnstileSiteKey }: { next: string; errorMessage: string | null; turnstileSiteKey?: string }) {
  const router = useRouter();
  const emailId = useId();
  const emailErrorId = useId();
  const formErrorId = useId();

  const [githubPending, setGithubPending] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [email, setEmail] = useState(() => linkEmail() ?? "");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [emailPending, setEmailPending] = useState(false);

  const checkPlace = useRef<HTMLDivElement>(null);
  const check = useRef<HumanCheck | null>(null);

  useEffect(() => {
    if (!turnstileSiteKey || !checkPlace.current) return;
    const started = startHumanCheck(checkPlace.current, turnstileSiteKey);
    check.current = started;
    return () => started.stop();
  }, [turnstileSiteKey]);

  // A failed attempt comes back here with the same sanitized destination.
  const retryPath = `/sign-in?next=${encodeURIComponent(next)}`;

  async function continueWithGitHub() {
    setGithubPending(true);
    setGithubError(null);
    // On success the client follows the redirect to github.com and this component unmounts.
    try {
      const { error } = await authClient.signIn.social({
        provider: "github",
        callbackURL: next,
        errorCallbackURL: retryPath,
      });
      if (!error) return;
    } catch {
      // A network failure rejects instead of returning an error. Fall through and let the person retry.
    }
    setGithubPending(false);
    setGithubError(GENERIC_ERROR);
  }

  async function sendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const parsed = emailSchema.safeParse(email.trim());
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }
    setEmailError(null);
    setEmailPending(true);
    try {
      const token = turnstileSiteKey ? await check.current?.token() : undefined;
      if (turnstileSiteKey && !token) {
        setFormError(HUMAN_CHECK_MESSAGE);
        return;
      }
      const { error } = await authClient.signIn.magicLink({
        email: parsed.data,
        callbackURL: next,
        errorCallbackURL: retryPath,
        ...(token ? { fetchOptions: { headers: { "x-captcha-response": token } } } : {}),
      });
      if (error) {
        setFormError(isHumanCheckCode(error.code) ? HUMAN_CHECK_MESSAGE : error.message || GENERIC_ERROR);
        return;
      }
      keepLinkEmail(parsed.data);
      router.push(`/sign-in/check-email?next=${encodeURIComponent(next)}`);
    } catch {
      // A network failure rejects instead of returning an error. Show the retry message.
      setFormError(GENERIC_ERROR);
    } finally {
      setEmailPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {errorMessage ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Fellows, TAs, instructors, staff, mentors and alumni</CardTitle>
            <CardDescription>
              Sign in with your GitHub account. Your invitation must name your GitHub login or a verified email.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {githubError ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{githubError}</AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
          <CardFooter>
            <Button type="button" className="w-full" onClick={continueWithGitHub} disabled={githubPending} aria-busy={githubPending}>
              {githubPending ? "Redirecting to GitHub…" : "Continue with GitHub"}
            </Button>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Partners, TAs, instructors, mentors and alumni</CardTitle>
            <CardDescription>
              Use the email address CTP staff invited. We will email you a sign-in link. It works once and expires in 15 minutes. You also type a code from an app on your phone.
            </CardDescription>
          </CardHeader>
          <form onSubmit={sendLink} noValidate>
            <CardContent className="flex flex-col gap-2">
              <Label htmlFor={emailId}>Email address</Label>
              <Input
                id={emailId}
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={emailError ? true : undefined}
                aria-describedby={emailError ? emailErrorId : formError ? formErrorId : undefined}
                disabled={emailPending}
              />
              {emailError ? (
                <p id={emailErrorId} className="text-sm text-destructive">
                  {emailError}
                </p>
              ) : null}
              {turnstileSiteKey ? <div ref={checkPlace} /> : null}
              {formError ? (
                <Alert variant="destructive" role="alert" id={formErrorId}>
                  <AlertDescription>{formError}</AlertDescription>
                </Alert>
              ) : null}
            </CardContent>
            <CardFooter>
              <Button type="submit" className="w-full" disabled={emailPending} aria-busy={emailPending}>
                {emailPending ? "Sending your link…" : "Email me a sign-in link"}
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  );
}
