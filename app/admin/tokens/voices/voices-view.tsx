"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { WhyBox } from "@/components/ctp/why-box";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";
import { idProblem, nameFrom, nameProblem, type AccountVoice, type AccountVoices, type RouterVoices, type Voice, type VoiceList } from "@/lib/ai/voice-list";

import { sendChange } from "../send-change";
import { Sample } from "./sample";

const WHY = {
  off: "Choosing voices isn't set up yet. It needs a newer classroom router, and its token for voices.",
  unavailable: "The classroom router didn't answer, so the voices can't be shown or changed right now. Apps keep the ones they have.",
};
const NO_LIST: Record<Exclude<AccountVoices["state"], "ok">, string> = {
  off: "The classroom router can't list the voices of our ElevenLabs account yet, so type an id.",
  no_key: "The classroom router has no ElevenLabs key, so there's nothing to pick from.",
  not_allowed: "The router's ElevenLabs key can't list voices. Allow it to read voices at ElevenLabs, or type an id.",
  failed: "ElevenLabs didn't give its list of voices. Reload the page to try again, or type an id.",
};

/** The voices apps can speak with. Every change is the whole list, so two people can't mix theirs up. */
export function VoicesView({ use, account }: { use: RouterVoices; account: AccountVoices }) {
  const heading = useRef<HTMLHeadingElement>(null);
  if (use.state !== "ok")
    return (
      <section aria-labelledby="voices" className="grid gap-2">
        <h2 id="voices" className="scroll-mt-20 font-heading text-xl font-semibold">Voices fellows can use</h2>
        <p className="max-w-prose text-muted-foreground">{WHY[use.state]}</p>
      </section>
    );
  const now: VoiceList = { voices: use.voices, default: use.default };
  const known = new Map(account.state === "ok" ? account.voices.map((voice) => [voice.id, voice]) : []);
  const saved = () => heading.current?.focus();
  const others = (voice: Voice) => now.voices.filter((each) => each !== voice);
  return (
    <section aria-labelledby="voices" className="grid min-w-0 gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="voices" ref={heading} tabIndex={-1} className="scroll-mt-20 font-heading text-xl font-semibold">Voices fellows can use</h2>
          <p className="max-w-prose text-muted-foreground">An app asks for a voice by its name here. One that names none gets the default. {use.set ? "Staff chose this list." : "This is the router's own list."}</p>
        </div>
        {now.voices.length < use.max ? <AddVoice now={now} account={account} onSaved={saved} /> : <p className="text-sm text-muted-foreground">{use.max} voices is the most.</p>}
      </div>
      <ul aria-labelledby="voices" className="divide-y divide-border rounded-lg border border-border">
        {now.voices.map((voice) => {
          const usual = voice.name === now.default;
          const theirs = known.get(voice.id);
          return (
            <li key={voice.name} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-medium"><span className="break-all">{voice.name}</span>{usual && <Badge variant="secondary">Default</Badge>}</p>
                <p className="text-sm break-all text-muted-foreground">{theirs ? `${theirs.name} at ElevenLabs, ` : "ElevenLabs id "}{voice.id}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {theirs?.sample && <Sample url={theirs.sample} name={voice.name} />}
                {!usual && (
                  <Change now={now} next={{ ...now, default: voice.name }} onSaved={saved} button="Make default" label={`Make default: ${voice.name}`} title={`Make ${voice.name} the default?`} done={`${voice.name} is the default`}>
                    Apps that name no voice will speak with this one, in place of {now.default}.
                  </Change>
                )}
                <Rename now={now} voice={voice} others={others(voice)} onSaved={saved} />
                {!usual && (
                  <Change now={now} next={{ ...now, voices: others(voice) }} onSaved={saved} button="Remove" label={`Remove ${voice.name}`} title={`Remove ${voice.name}?`} done={`${voice.name} is removed`} destructive>
                    Apps that ask for {voice.name} stop speaking until they name another voice.
                  </Change>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="max-w-prose text-sm text-muted-foreground">To remove the default, make another voice the default first.</p>
      {use.set && (
        <div>
          <Change now={now} next={null} onSaved={saved} button="Use the router's own list" title="Go back to the router's own list?" done="The router's own list is back" destructive>
            That list has {use.own.voices.map(({ name }) => name).join(", ")}, and the default is {use.own.default}. Apps that ask for another name stop speaking.
          </Change>
        </div>
      )}
    </section>
  );
}

type Saving = { now: VoiceList; onSaved: () => void };

/** A window with one change to the list. It says why it's made, and what happened. */
function ChangeWindow({ now, next, onSaved, button, label, title, about, done, destructive, primary, onOpen, children }: Saving & { /** Undefined while there's nothing to save. */ next: VoiceList | null | undefined; button: string; label?: string; title: string; about: ReactNode; done: string; destructive?: boolean; primary?: boolean; onOpen?: () => void; children?: (busy: boolean) => ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const closed = useRef(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || next === undefined || !saysWhy(note)) return;
    setBusy(true);
    setProblem(null);
    const answer = await sendChange("/api/admin/router-voices", { list: next, seen: { voices: now.voices.map(({ name, id }) => ({ name, id })), default: now.default }, note });
    setBusy(false);
    if (answer.ok) {
      closed.current = true;
      setOpen(false);
      toast.success(done, { description: "Apps follow within a minute." });
    } else setProblem(answer.message);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(to) => {
        if (busy) return;
        if (to) {
          setNote("");
          setProblem(null);
          onOpen?.();
        }
        setOpen(to);
      }}
    >
      <DialogTrigger asChild><Button type="button" variant={primary ? "default" : "outline"} size={primary ? "default" : "sm"} aria-label={label}>{button}</Button></DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto"
        onCloseAutoFocus={(event) => {
          // The button that opened it can be gone now.
          if (!closed.current) return;
          closed.current = false;
          event.preventDefault();
          onSaved();
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{about}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void save(event)} noValidate className="grid min-w-0 gap-4">
          {children?.(busy)}
          <WhyBox value={note} onChange={setNote} needed disabled={busy} />
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={busy || next === undefined || !saysWhy(note)}>{busy ? "Saving..." : button}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A change with nothing to fill in but why. */
const Change = ({ children, ...props }: Omit<Parameters<typeof ChangeWindow>[0], "about" | "children"> & { children: ReactNode }) => <ChangeWindow {...props} about={children} />;

function Box({ label, value, onChange, problem, disabled, about }: { label: string; value: string; onChange: (value: string) => void; problem: string | null; disabled: boolean; about?: string }) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} autoComplete="off" spellCheck={false} aria-invalid={problem ? true : undefined} aria-describedby={`${id}-about`} />
      <p id={`${id}-about`} className={problem ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{problem ?? about}</p>
    </div>
  );
}

function Rename({ now, voice, others, onSaved }: Saving & { voice: Voice; others: Voice[] }) {
  const [name, setName] = useState(voice.name);
  const problem = name === voice.name ? null : nameProblem(name, others);
  const next = name === voice.name || problem ? undefined : { voices: now.voices.map((each) => (each === voice ? { ...voice, name } : each)), default: now.default === voice.name ? name : now.default };
  return (
    <ChangeWindow now={now} next={next} onSaved={onSaved} onOpen={() => setName(voice.name)} button="Rename" label={`Rename ${voice.name}`} title={`Rename ${voice.name}`} done={`${voice.name} is now ${name}`} about={`Apps that ask for ${voice.name} stop speaking until they use the new name.`}>
      {(busy) => <Box label="New name" value={name} onChange={setName} problem={problem} disabled={busy} about="Letters, numbers, - and _. Apps send this." />}
    </ChangeWindow>
  );
}

const SHOWN = 8;

function AddVoice({ now, account, onSaved }: Saving & { account: AccountVoices }) {
  const group = useId();
  const [typing, setTyping] = useState(account.state !== "ok");
  const [find, setFind] = useState("");
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const used = new Set(now.voices.map((voice) => voice.id));
  const free = account.state === "ok" ? account.voices.filter((voice) => !used.has(voice.id)) : [];
  const matches = free.filter((voice) => voice.name.toLowerCase().includes(find.trim().toLowerCase()));
  const picked = free.find((voice) => voice.id === id);
  const problems = { id: id === "" ? null : idProblem(id), name: name === "" ? null : nameProblem(name, now.voices) };
  const ready = id !== "" && name !== "" && !problems.id && !problems.name && (typing || picked !== undefined);
  const pick = (voice: AccountVoice) => {
    setId(voice.id);
    setName(nameFrom(voice.name, now.voices));
  };
  const reset = (to: boolean) => {
    setTyping(to);
    setFind("");
    setId("");
    setName("");
  };
  // The one they picked stays in sight, whatever they look for next.
  const shown = [...(picked && !matches.slice(0, SHOWN).includes(picked) ? [picked] : []), ...matches.slice(0, SHOWN)];
  return (
    <ChangeWindow primary now={now} next={ready ? { ...now, voices: [...now.voices, { name, id }] } : undefined} onSaved={onSaved} onOpen={() => reset(account.state !== "ok")} button="Add voice" title="Add a voice" done={`${name} is added`} about={account.state === "ok" ? "Pick one from our ElevenLabs account, or type its id." : NO_LIST[account.state]}>
      {(busy) => (
        <>
          {!typing && (
            <fieldset className="grid min-w-0 gap-3" disabled={busy}>
              <legend className="mb-2 text-sm font-medium">Voices in our ElevenLabs account</legend>
              <Input aria-label="Find a voice" placeholder="Find a voice" value={find} onChange={(event) => setFind(event.target.value)} autoComplete="off" />
              {shown.length > 0 && (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {shown.map((voice) => (
                    <li key={voice.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <label className="flex min-w-0 items-center gap-3 text-sm">
                        <input type="radio" name={group} className="size-4 shrink-0 accent-primary" checked={voice.id === id} onChange={() => pick(voice)} />
                        <span className="min-w-0 break-words">{voice.name}</span>
                      </label>
                      {voice.sample && <Sample url={voice.sample} name={voice.name} />}
                    </li>
                  ))}
                </ul>
              )}
              <p role="status" className="text-sm text-muted-foreground">
                {matches.length === 0 ? (free.length === 0 ? "Every voice in the account is in the list already." : "No voice has that in its name.") : matches.length > SHOWN ? `The first ${SHOWN} of ${matches.length}. Type part of a name to find more.` : ""}
                {account.state === "ok" && account.more && " The account has more voices than this list. Type the id of another one."}
              </p>
            </fieldset>
          )}
          {typing && <Box label="ElevenLabs voice id" value={id} onChange={(value) => setId(value.trim())} problem={problems.id} disabled={busy} about="Nobody checks this id. If it's wrong, apps can't speak with it. Some voices cost more credits than others." />}
          {account.state === "ok" && <Button type="button" variant="link" className="h-auto justify-self-start p-0" onClick={() => reset(!typing)} disabled={busy}>{typing ? "Pick from the account" : "Type an id instead"}</Button>}
          <Box label="Name in apps" value={name} onChange={setName} problem={problems.name} disabled={busy} about="Letters, numbers, - and _. Apps send this." />
        </>
      )}
    </ChangeWindow>
  );
}
