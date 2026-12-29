"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { BackupCodes, ConnectSteps, type Connect } from "@/app/sign-in/code/connect-app";
import { PageHeader } from "@/components/ctp/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const LOST = "We couldn't tell if that worked. Check your connection, then reload the page.";

/** `connect` is null once an app is connected. */
export function AuthenticatorView({ email, connect }: { email: string; connect: Connect | null }) {
  const id = useId();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy || code.trim() === "") return;
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch("/api/me/authenticator", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ code }) });
      const body = (await response.json().catch(() => null)) as { message?: string; backupCodes?: string[] } | null;
      if (response.ok && body?.backupCodes) return setBackupCodes(body.backupCodes);
      setProblem(body?.message ?? LOST);
      setCode("");
    } catch {
      setProblem(LOST);
    } finally {
      setBusy(false);
    }
  }

  if (backupCodes) return <BackupCodes codes={backupCodes} onDone={() => window.location.assign("/me")} />;
  if (!connect)
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title="Your authenticator app" description={`Your app is connected. You can sign in with GitHub, or with a link that we email to ${email} and a code from the app.`} />
        <p className="max-w-prose">Lost your phone and your backup codes, or have a new phone? Ask CTP staff to reset your app. Then connect it here again.</p>
        <Button asChild variant="outline" className="self-start">
          <Link href="/me">Back to your dashboard</Link>
        </Button>
      </div>
    );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Set up an authenticator app" description={`You sign in with GitHub. With an app you can also use a link that we email to ${email}, for example when you can't get into GitHub. Email links don't work for you until you've done this.`} />
      <form onSubmit={(event) => void send(event)} className="grid max-w-xl gap-6">
        <ConnectSteps {...connect} />
        <div className="grid gap-2">
          <Label htmlFor={id}>Code from the app</Label>
          <Input id={id} name="code" value={code} onChange={(event) => setCode(event.target.value)} autoComplete="one-time-code" inputMode="numeric" autoCapitalize="none" spellCheck={false} maxLength={40} className="max-w-48 text-lg tracking-widest" aria-describedby={`${id}-about`} aria-invalid={problem !== null} />
          <p id={`${id}-about`} className="text-sm text-muted-foreground">It has 6 digits, and a new one comes every 30 seconds.</p>
        </div>
        {problem && (
          <Alert variant="destructive">
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" disabled={busy || code.trim() === ""}>
            {busy ? "Checking..." : "Connect"}
          </Button>
          <Button asChild size="lg" variant="ghost">
            <Link href="/me">Not now</Link>
          </Button>
        </div>
      </form>
    </div>
  );
}
