"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { BackupCodes, CodeBox, ConnectSteps, keptAfterWrong, StepHeader, tooShort, useWaitForBackupCodes, type Connect, type Problem } from "@/app/sign-in/code/connect-app";
import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";

const LOST = "We couldn't tell if that worked. Check your connection, then reload the page.";

/** `connect` is null once an app is connected. */
export function AuthenticatorView({ email, connect }: { email: string; connect: Connect | null }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  useWaitForBackupCodes(busy);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy || code.trim() === "") return;
    const short = tooShort(code);
    setProblem(short);
    if (short) return;
    setBusy(true);
    try {
      const response = await fetch("/api/me/authenticator", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ code }) });
      const body = (await response.json().catch(() => null)) as { message?: string; backupCodes?: string[] } | null;
      if (response.ok && body?.backupCodes) return setBackupCodes(body.backupCodes);
      setProblem({ text: body?.message ?? LOST });
      setCode(keptAfterWrong(code));
    } catch {
      setProblem({ text: LOST });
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
      <StepHeader title="Set up an authenticator app" description={`You sign in with GitHub. With an app you can also use a link that we email to ${email}, for example when you can't get into GitHub. Email links don't work for you until you've done this.`} />
      <form onSubmit={(event) => void send(event)} className="grid max-w-xl gap-6">
        <ConnectSteps {...connect} />
        <CodeBox label="Code from the app" about="It has 6 digits, and a new one comes every 30 seconds." code={code} onChange={setCode} problem={problem} digitsOnly checking={busy} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" disabled={busy || code.trim() === ""}>
            {busy ? "Checking..." : "Connect"}
          </Button>
          {busy ? (
            <Button type="button" size="lg" variant="ghost" disabled>
              Not now
            </Button>
          ) : (
            <Button asChild size="lg" variant="ghost">
              <Link href="/me">Not now</Link>
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
