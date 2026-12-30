"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { kindOf, SIX_DIGITS } from "@/lib/auth/typed-code";

export type Connect = {
  /** The QR code, row by row. True is dark. */
  squares: boolean[][];
  /** For someone who's on the phone that has the app. */
  setUpLink: string;
  setUpKey: string;
  /** An earlier sign-in got another key, so the entry it left in their app never gives a right code. */
  startedBefore: boolean;
};

/** A new object each time, so the same words twice still count as a new problem. */
export type Problem = { text: string };

/** What to say before anything is sent, or null when the code can go. */
export const tooShort = (code: string): Problem | null => (kindOf(code) === "short" ? { text: SIX_DIGITS } : null);

/** What stays in the box after a wrong code. A backup code is long, so they can look at it and correct it. */
export const keptAfterWrong = (code: string) => (kindOf(code) === "backup" ? code : "");

/** The title of a step. Steps follow each other on one page, so each names the tab, and one that comes after another takes the focus. */
export function StepHeader({ title, description, follows = false }: { title: string; description: ReactNode; follows?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} | CTP Engineering Platform`;
    if (follows) heading.current?.focus();
  }, [title, follows]);
  return <PageHeader title={title} description={description} titleRef={heading} />;
}

/** The box for the code, with what's wrong right under it. */
export function CodeBox({ label, about, code, onChange, problem, digitsOnly, checking, disabled, autoFocus }: { label: string; about: string; code: string; onChange: (code: string) => void; problem: Problem | null; /** No backup codes here. */ digitsOnly: boolean; /** Nothing can change while a code is being checked. */ checking: boolean; disabled?: boolean; autoFocus?: boolean }) {
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (problem) box.current?.focus();
  }, [problem]);
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input ref={box} id={id} name="code" value={code} onChange={(event) => onChange(event.target.value)} autoComplete="one-time-code" inputMode={digitsOnly ? "numeric" : "text"} autoCapitalize="none" spellCheck={false} maxLength={40} readOnly={checking} disabled={disabled} autoFocus={autoFocus} className="max-w-48 text-lg tracking-widest" aria-describedby={problem ? `${id}-problem ${id}-about` : `${id}-about`} aria-invalid={problem !== null} />
      <p id={`${id}-about`} className="text-sm text-muted-foreground">{about}</p>
      {problem && (
        <Alert variant="destructive">
          <AlertDescription id={`${id}-problem`}>{problem.text}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

/** Easier to read and type in fours. Apps ignore the spaces. */
const inFours = (key: string) => key.match(/.{1,4}/g)?.join(" ") ?? key;

function CopyButton({ text, instead, size, children }: { text: string; /** What to do when the browser doesn't let us copy. */ instead: string; size?: "lg"; children: ReactNode }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  async function copy() {
    try {
      // Some browsers have no clipboard for us, and then this throws too.
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  }
  return (
    <>
      <Button type="button" variant="outline" size={size} onClick={() => void copy()}>{children}</Button>
      <span role="status" className="text-sm text-muted-foreground">{copied === "yes" ? "Copied" : copied === "no" ? `That didn't copy. ${instead}` : ""}</span>
    </>
  );
}

/**
 * How to connect an app, for both places where someone does it: after their first email link, and on their dashboard.
 * A phone can't scan its own screen, so there the button and the key come before the QR code.
 */
export function ConnectSteps({ squares, setUpLink, setUpKey, startedBefore }: Connect) {
  return (
    <div className="grid gap-6">
      {startedBefore && (
        <Alert>
          <AlertDescription>You started this before. Wasn&apos;t you? Tell CTP staff before you go on. In your app, delete the old CUNY Tech Prep entry first, then scan this new code.</AlertDescription>
        </Alert>
      )}
      <ol className="grid list-decimal gap-6 pl-5">
        <li>Get the app, if you don&apos;t have one. Google Authenticator and Microsoft Authenticator are free, for iPhone and Android. A password manager that makes codes, like 1Password, works too.</li>
        <li>
          <div className="grid gap-4">
            <Button asChild size="lg" className="w-fit sm:hidden pointer-coarse:inline-flex">
              <a href={setUpLink}>Open my authenticator app</a>
            </Button>
            <div className="grid gap-3 max-sm:order-last pointer-coarse:order-last">
              <p>Open the app, press + and scan this square with the app, not with your phone&apos;s camera. In Microsoft Authenticator, choose Other.</p>
              <QrCode squares={squares} />
            </div>
            <div className="grid gap-3">
              <p>
                <span className="sm:hidden pointer-coarse:inline">Nothing opened, or the wrong app?</span>
                <span className="max-sm:hidden pointer-coarse:hidden">Can&apos;t scan it?</span> Copy this key. In your app choose to add an account by typing a key, and call it CUNY Tech Prep.
              </p>
              <code className="w-fit max-w-full rounded-md bg-muted px-3 py-2 break-words select-all">{inFours(setUpKey)}</code>
              <div className="flex flex-wrap items-center gap-2">
                <CopyButton text={setUpKey} instead="Select the key instead.">Copy the key</CopyButton>
              </div>
              <p className="text-sm text-muted-foreground">Don&apos;t share it. Whoever has it can make your codes.</p>
            </div>
          </div>
        </li>
        <li>Type the code that the app shows.</li>
      </ol>
    </div>
  );
}

/** Dark on white in both themes, or some phones can't read it. */
function QrCode({ squares }: { squares: boolean[][] }) {
  const path = squares.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <svg role="img" aria-label="QR code for your authenticator app. The key on this page does the same." viewBox={`0 0 ${squares.length} ${squares.length}`} shapeRendering="crispEdges" className="size-52 rounded-md border border-border">
      <rect width="100%" height="100%" fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}

/** Shown once, right after the first right code. So leaving asks first, until they say that they saved them. */
/** While the answer with their backup codes is on its way: it comes once, and they'd need a reset without it. */
export const useWaitForBackupCodes = (waiting: boolean) => useAskBeforeLeaving(() => waiting, "Your backup codes are on their way, and we can't show them again. Leave anyway?");

export function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const saved = useRef(false);
  useAskBeforeLeaving(() => !saved.current, "Did you save your backup codes? We can't show them again. Leave anyway?");
  return (
    <div className="flex flex-col gap-8">
      <StepHeader follows title="Save your backup codes" description="Your app is connected. These are for when you don't have your phone. Each works once, and this is the only time we show them." />
      <div data-print-alone className="grid gap-4">
        <p className="hidden max-w-prose print:block">Backup codes for the CUNY Tech Prep platform. When you sign in by email and don&apos;t have your phone, type one of these in place of the code from your app. Each works once.</p>
        <ul className="grid w-fit grid-cols-2 gap-x-8 gap-y-2 rounded-lg border border-border p-4 font-mono" aria-label="Backup codes">
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
      </div>
      <p className="max-w-prose">Keep them somewhere other than your phone, like a password manager or on paper.</p>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton size="lg" text={codes.join("\n")} instead="Select them instead.">Copy the codes</CopyButton>
        <Button size="lg" variant="outline" onClick={() => window.print()}>Print</Button>
      </div>
      <Button
        size="lg"
        className="self-start"
        onClick={() => {
          saved.current = true;
          onDone();
        }}
      >
        I saved them, continue
      </Button>
    </div>
  );
}
