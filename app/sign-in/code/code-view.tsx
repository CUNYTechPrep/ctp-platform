"use client";

import { useId, useState, type FormEvent } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";

import { BackupCodes, ConnectSteps, type Connect } from "./connect-app";

const LOST = "We couldn't tell if that worked. Check your connection, then try again.";
/** The last step of signing in by email. `connect` is there only until they typed a first right code. */
export function CodeView({ next, email, connect }: { next: string; email: string; connect: Connect | null }) {
  const id = useId();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<{ backupCodes?: string[]; left?: number } | null>(null);

  // A full page load, so the menu at the top knows who's signed in.
  const goOn = () => window.location.assign(next);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy || code.trim() === "") return;
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch("/api/sign-in/code", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ code }) });
      const body = (await response.json().catch(() => null)) as { message?: string; backupCodes?: string[]; left?: number } | null;
      if (response.ok && (body?.backupCodes || body?.left !== undefined)) return setDone(body);
      if (response.ok) return goOn();
      setProblem(body?.message ?? LOST);
      setCode("");
    } catch {
      setProblem(LOST);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await authClient.signOut().catch(() => null);
    window.location.assign("/sign-in");
  }

  if (done?.backupCodes) return <BackupCodes codes={done.backupCodes} onDone={goOn} />;
  if (done)
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="You're signed in" description={`You used a backup code. ${done.left === 0 ? "That was your last one, so ask CTP staff to reset your authenticator app before you need another." : `You have ${done.left} left.`} If you don't have the app anymore, ask CTP staff to reset it.`} />
        <Button size="lg" className="self-start" onClick={goOn}>Continue</Button>
      </div>
    );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={connect ? "Connect an authenticator app" : "Type your code"}
        description={connect ? "When you sign in by email, you also type a code from an app on your phone. You connect the app once." : `Open your authenticator app and type the code for CUNY Tech Prep. You're signing in as ${email}.`}
      />
      <form onSubmit={(event) => void send(event)} className="grid max-w-xl gap-6">
        {connect && <ConnectSteps {...connect} />}
        <div className="grid gap-2">
          <Label htmlFor={id}>{connect ? "Code from the app" : "Code"}</Label>
          <Input id={id} name="code" value={code} onChange={(event) => setCode(event.target.value)} autoComplete="one-time-code" inputMode={connect ? "numeric" : "text"} autoCapitalize="none" spellCheck={false} maxLength={40} className="max-w-48 text-lg tracking-widest" aria-describedby={`${id}-about`} aria-invalid={problem !== null} autoFocus={connect === null} />
          <p id={`${id}-about`} className="text-sm text-muted-foreground">
            {connect ? "It has 6 digits, and a new one comes every 30 seconds." : "It has 6 digits. No phone with you? Type one of your backup codes."}
          </p>
        </div>
        {problem && (
          <Alert variant="destructive">
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" disabled={busy || code.trim() === ""}>
            {busy ? "Checking..." : connect ? "Connect and sign in" : "Sign in"}
          </Button>
          <Button type="button" size="lg" variant="ghost" onClick={() => void signOut()}>
            Sign in another way
          </Button>
        </div>
        {!connect && <p className="text-sm text-muted-foreground">Lost your phone and your backup codes? Ask CTP staff to reset your authenticator app.</p>}
      </form>
    </div>
  );
}
