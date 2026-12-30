"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";
import { timeOverHref } from "@/lib/auth/redirect";
import { forgetChats } from "@/lib/brainstorm/forget-chats";
import { forgetDrafts } from "@/lib/team-notes/forget-drafts";

import { BackupCodes, CodeBox, ConnectSteps, keptAfterWrong, StepHeader, tooShort, useWaitForBackupCodes, type Connect, type Problem } from "./connect-app";

const LOST = "We couldn't tell if that worked. Check your connection, then try again.";
const APP = "An authenticator app is a free app on your phone that shows a 6-digit code. It keeps others out, even if they get into your email. You connect it once. After that, you type its code each time you sign in by email.";

export type CodeViewProps = {
  next: string;
  email: string;
  /** How long this sign-in still waits for a code. */
  time: { until: string; msLeft: number };
  /** Only until they typed a first right code. */
  connect: Connect | null;
  /** There were too many wrong codes before they opened the page, and none counts yet. */
  locked?: string;
};

/** The last step of signing in by email. */
export function CodeView({ next, email, time, connect, locked: lockedBefore }: CodeViewProps) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [locked, setLocked] = useState(lockedBefore ?? null);
  const [done, setDone] = useState<{ backupCodes?: string[]; left?: number } | null>(null);
  useWaitForBackupCodes(busy && connect !== null);
  const backButton = useRef<HTMLButtonElement>(null);
  const [endsAt] = useState(() => Date.now() + time.msLeft);

  // Not while a code is being checked, because it may be right. And whoever is locked out reads how long to wait.
  const waits = !done && !busy && locked === null;
  useEffect(() => {
    if (!waits) return;
    const timer = setTimeout(() => router.replace(timeOverHref(next)), Math.max(0, endsAt - Date.now()));
    return () => clearTimeout(timer);
  }, [waits, endsAt, next, router]);

  // The box is off then, so the focus would be nowhere.
  useEffect(() => {
    if (locked !== null) backButton.current?.focus();
  }, [locked]);

  // A full page load, so the menu at the top knows who's signed in.
  const goOn = () => window.location.assign(next);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy || locked !== null || code.trim() === "") return;
    const short = tooShort(code);
    setProblem(short);
    if (short) return;
    setBusy(true);
    try {
      const response = await fetch("/api/sign-in/code", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ code }) });
      const body = (await response.json().catch(() => null)) as { message?: string; backupCodes?: string[]; left?: number } | null;
      if (response.ok && (body?.backupCodes || body?.left !== undefined)) return setDone(body);
      if (response.ok) return goOn();
      setCode(keptAfterWrong(code));
      if (response.status === 429 && body?.message) setLocked(body.message);
      else setProblem({ text: body?.message ?? LOST });
    } catch {
      setProblem({ text: LOST });
    } finally {
      setBusy(false);
    }
  }

  // Also for "Back to sign in": the sign-in page sends whoever still waits for a code back here.
  async function signOut() {
    setProblem(null);
    const result = await authClient.signOut().catch(() => null);
    // The sign-in page would send them right back here.
    if (!result || result.error) return setProblem({ text: "We couldn't end this sign-in. Check your connection, then try again." });
    forgetDrafts();
    forgetChats();
    window.location.assign("/sign-in");
  }

  if (done?.backupCodes) return <BackupCodes codes={done.backupCodes} onDone={goOn} />;
  if (done)
    return (
      <div className="flex flex-col gap-8">
        <StepHeader follows title="You're signed in" description={`You used a backup code. ${done.left === 0 ? "That was your last one, so ask CTP staff to reset your authenticator app before you need another." : `You have ${done.left} left.`} If you don't have the app anymore, ask CTP staff to reset it.`} />
        <Button size="lg" className="self-start" onClick={goOn}>Continue</Button>
      </div>
    );

  return (
    <div className="flex flex-col gap-8">
      <StepHeader title={connect ? "Connect an authenticator app" : "Type your code"} description={connect ? APP : `Open your authenticator app and type the code for CUNY Tech Prep. You're signing in as ${email}.`} />
      <form onSubmit={(event) => void send(event)} className="grid max-w-xl gap-6">
        {locked === null && <p>You have until {time.until}. If you run out of time, ask for a new link and start again.</p>}
        {connect && <ConnectSteps {...connect} />}
        <CodeBox
          label={connect ? "Code from the app" : "Code"}
          about={connect ? "It has 6 digits, and a new one comes every 30 seconds." : "It has 6 digits. No phone with you? Type one of your backup codes."}
          code={code}
          onChange={setCode}
          problem={problem}
          digitsOnly={connect !== null}
          checking={busy}
          disabled={locked !== null}
          autoFocus={connect === null && locked === null}
        />
        {locked !== null && (
          <Alert variant="destructive">
            <AlertDescription>{locked}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          {locked === null ? (
            <>
              <Button type="submit" size="lg" disabled={busy || code.trim() === ""}>
                {busy ? "Checking..." : connect ? "Connect and sign in" : "Sign in"}
              </Button>
              <Button type="button" size="lg" variant="ghost" disabled={busy} onClick={() => void signOut()}>
                Start again with a new link
              </Button>
            </>
          ) : (
            <Button ref={backButton} type="button" size="lg" onClick={() => void signOut()}>
              Back to sign in
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{connect ? "Stuck? Ask the person at CTP who invited you." : "New phone, or deleted the app? Use a backup code. No backup codes? Ask CTP staff to reset your app, so you can connect it again."}</p>
      </form>
    </div>
  );
}
