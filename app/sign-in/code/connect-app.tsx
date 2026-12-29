"use client";

import { useState } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";

export type Connect = { /** The QR code, row by row. True is dark. */ squares: boolean[][]; /** For someone who's on the phone that has the app. */ setUpLink: string; setUpKey: string };

/** Easier to read and type in fours. Apps ignore the spaces. */
const inFours = (key: string) => key.match(/.{1,4}/g)?.join(" ") ?? key;

/** How to connect an app, for both places where someone does it: after their first email link, and on their dashboard. */
export function ConnectSteps({ squares, setUpLink, setUpKey }: Connect) {
  return (
    <ol className="grid list-decimal gap-6 pl-5">
      <li>Get an authenticator app if you don&apos;t have one, like Google Authenticator, Microsoft Authenticator or 1Password.</li>
      <li>
        <div className="grid gap-3">
          <p>Add an account in the app, and scan this with it.</p>
          <QrCode squares={squares} />
          <p>
            On your phone now? <a href={setUpLink} className="text-link underline underline-offset-4">Open it in your app</a>, or type this key there:
          </p>
          <code className="w-fit max-w-full rounded-md bg-muted px-3 py-2 break-words select-all">{inFours(setUpKey)}</code>
          <p className="text-sm text-muted-foreground">Don&apos;t share it. Whoever has it can make your codes.</p>
        </div>
      </li>
      <li>Type the code that the app shows.</li>
    </ol>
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

/** Shown once, right after the first right code. */
export function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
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
