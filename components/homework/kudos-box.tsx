"use client";

import { useState } from "react";

import { Combobox } from "@/components/ctp/combobox";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { kudoSentence, MAX_KUDOS, MAX_KUDO_CHARS, MAX_WHO_CHARS, namedKudos, type Kudo, type Kudos } from "@/lib/homework/entry";

/** A fellow in any section of the cohort. */
export type Helper = { name: string; section: string; /** Their profile, when they can read kudos about them. */ to?: string };

const NO_ONE = "No one this week";
const plain = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "");
const isNoOne = (who: string) => plain(who) === plain(NO_ONE);
const SHORT_FOR_NO_ONE = ["no one", "noone", "no-one", "nobody"];
/** The name they started, when they type in the box that says "No one this week" or delete from it. */
const nameOver = (typed: string) => (typed.startsWith(NO_ONE) ? typed.slice(NO_ONE.length).trimStart() : typed.length > 1 && NO_ONE.startsWith(typed) ? "" : typed);
const NEW_KUDO: Kudo = { who: "", helpedWith: "", now: "" };

export function KudosToRead({ kudos }: { kudos: Kudos }) {
  const named = namedKudos(kudos);
  if (named.length === 0) return <p>{kudos.noOne ? "No one this week." : "Nothing written yet."}</p>;
  return (
    <ul className="grid gap-1">
      {named.map((kudo, index) => (
        <li key={index} className="break-words">
          {kudoSentence(kudo)}
        </li>
      ))}
    </ul>
  );
}

/** One blank in the sentence. It grows with what they type, and stays one line of text. */
function Blank({ label, placeholder, value, readOnly, onChange }: { label: string; placeholder: string; value: string; readOnly: boolean; onChange: (value: string) => void }) {
  return <Textarea aria-label={label} placeholder={placeholder} rows={1} className="field-sizing-content min-h-9 min-w-0 flex-1 basis-56 resize-none py-1.5" value={value} maxLength={MAX_KUDO_CHARS} readOnly={readOnly} onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, " "))} />;
}

/** Who helped them this week, as a sentence with blanks for each person, or no one. */
export function KudosBox({ kudos: { noOne, people }, helpers, readOnly, onChange }: { kudos: Kudos; helpers: Helper[]; readOnly: boolean; onChange: (kudos: Kudos) => void }) {
  // Picking "No one" by accident shouldn't cost them what they typed.
  const [before, setBefore] = useState(NEW_KUDO);
  // A person they just added gets the cursor.
  const [added, setAdded] = useState(false);
  const lines = noOne ? [{ ...NEW_KUDO, who: NO_ONE }] : people.length > 0 ? people : [NEW_KUDO];
  const save = (next: Kudo[]) => onChange({ noOne: false, people: next });
  const patch = (at: number, values: Partial<Kudo>) => save(lines.map((line, index) => (index === at ? { ...line, ...values } : line)));
  // It's only an answer on its own, so it isn't in the list once there's a second person.
  const options = [...(lines.length === 1 ? [{ value: NO_ONE, last: true }] : []), ...helpers.map(({ name, section, to }) => ({ value: name, id: to, hint: section }))];

  /** `to` only comes with a pick from the list. Typing the same name isn't one, because the page says that nobody else reads it then. */
  function changeWho(at: number, who: string, to?: string) {
    if (lines.length === 1 && isNoOne(who)) {
      if (!noOne) setBefore(lines[0]!);
      onChange({ noOne: true, people: [] });
    } else if (noOne) {
      save([{ who: nameOver(who), helpedWith: before.helpedWith, now: before.now, ...(to && { to }) }]);
    }
    else {
      const line = lines[at]!;
      save(lines.map((one, index) => (index === at ? { who, helpedWith: line.helpedWith, now: line.now, ...(to && { to }) } : one)));
    }
  }

  /** "No one" on its own is that answer too, but only once they've left the box. It could still become a name. */
  function leaveWho() {
    const { who, helpedWith, now } = lines[0]!;
    if (!readOnly && !noOne && lines.length === 1 && SHORT_FOR_NO_ONE.includes(plain(who)) && !(helpedWith + now).trim()) changeWho(0, NO_ONE);
  }

  return (
    <fieldset id="kudos" className="grid min-w-0 scroll-mt-20 gap-4 rounded-lg border border-border bg-card p-4">
      <legend className="px-1 font-heading text-lg font-semibold">Who helped you this week, and how?</legend>
      <p className="text-sm text-muted-foreground">Finish the sentence, and add as many people as you like. One kudos each sprint is enough, and “No one this week” is fine in the other week. Pick a fellow from the list, and they get to read it as kudos, with your name. A name you type yourself is only for the people who read your entry.</p>
      {lines.map(({ who, helpedWith, now, to }, index) => (
        <div key={index} role="group" aria-label={`Person ${index + 1}`} className="grid gap-3 not-first-of-type:border-t not-first-of-type:border-border not-first-of-type:pt-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
            <Combobox label="Who helped you" className="w-full sm:w-56" placeholder="Pick or type a name" value={who} options={options} noMatch="No fellow has that name. You can still use it." maxLength={MAX_WHO_CHARS} readOnly={readOnly} autoFocus={added && index === lines.length - 1} onChange={(value) => changeWho(index, value)} onPick={({ value, id }) => changeWho(index, value, id)} onLeave={leaveWho} />
            {!noOne && (
              <>
                <span>helped me with</span>
                <Blank label="What they helped you with" placeholder="reading the server logs" value={helpedWith} readOnly={readOnly} onChange={(value) => patch(index, { helpedWith: value })} />
              </>
            )}
          </div>
          {!noOne && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
              <span>and now</span>
              <Blank label="What's different now" placeholder="I can find a bug on my own" value={now} readOnly={readOnly} onChange={(value) => patch(index, { now: value })} />
              {!readOnly && lines.length > 1 && (
                <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${who.trim() || `person ${index + 1}`}`} onClick={() => save(lines.filter((_, at) => at !== index))}>
                  Remove
                </Button>
              )}
            </div>
          )}
          {to && <p className="text-sm text-muted-foreground">{who} can read this on their own page once you turn it in.</p>}
        </div>
      ))}
      {noOne && <p className="text-sm text-muted-foreground">That&apos;s a full answer. Your TA or instructor will check in with you.</p>}
      {!readOnly && !noOne && lines.length < MAX_KUDOS && (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          onClick={() => {
            setAdded(true);
            save([...lines, NEW_KUDO]);
          }}
        >
          Add another person
        </Button>
      )}
    </fieldset>
  );
}
