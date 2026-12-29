"use client";

import { useId, useState, type FormEvent } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";

export type Connect = { /** The QR code, row by row. True is dark. */ squares: boolean[][]; /** For someone who's on the phone that has the app. */ setUpLink: string; setUpKey: string };

const LOST = "We couldn't tell if that worked. Check your connection, then try again.";
/** Easier to read and type in fours. Apps ignore the spaces. */
const inFours = (key: string) => key.match(/.{1,4}/g)?.join(" ") ?? key;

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
        {connect && (
          <ol className="grid list-decimal gap-6 pl-5">
            <li>Get an authenticator app if you don&apos;t have one, like Google Authenticator, Microsoft Authenticator or 1Password.</li>
            <li>
              <div className="grid gap-3">
                <p>Add an account in the app, and scan this with it.</p>
                <QrCode squares={connect.squares} />
                <p>
                  On your phone now? <a href={connect.setUpLink} className="text-link underline underline-offset-4">Open it in your app</a>, or type this key there:
                </p>
                <code className="w-fit max-w-full rounded-md bg-muted px-3 py-2 break-words select-all">{inFours(connect.setUpKey)}</code>
                <p className="text-sm text-muted-foreground">Don&apos;t share it. Whoever has it can make your codes.</p>
              </div>
            </li>
            <li>Type the code that the app shows.</li>
          </ol>
        )}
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

/** Dark on white in both themes, or some phones can't read it. */
function QrCode({ squares }: { squares: boolean[][] }) {
  const path = squares.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <svg role="img" aria-label="QR code for your authenticator app. The key below does the same." viewBox={`0 0 ${squares.length} ${squares.length}`} shapeRendering="crispEdges" className="size-52 rounded-md border border-border">
      <rect width="100%" height="100%" fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}

function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const copy = () => navigator.clipboard.writeText(codes.join("\n")).then(() => setCopied("yes"), () => setCopied("no"));
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Save your backup codes" description="Your app is connected. These are for when you don't have your phone. Each works once, and this is the only time we show them." />
      <ul className="grid w-fit grid-cols-2 gap-x-8 gap-y-2 rounded-lg border border-border p-4 font-mono" aria-label="Backup codes">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <p className="max-w-prose">Keep them somewhere other than your phone, like a password manager or on paper.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="lg" onClick={onDone}>I saved them, continue</Button>
        <Button size="lg" variant="outline" onClick={() => void copy()}>Copy</Button>
        <span role="status" className="text-sm text-muted-foreground">{copied === "yes" ? "Copied" : copied === "no" ? "That didn't copy. Select them instead." : ""}</span>
      </div>
    </div>
  );
}
