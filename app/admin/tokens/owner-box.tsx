import { useId } from "react";

import { Combobox, type ComboboxOption } from "@/components/ctp/combobox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ENVIRONMENT_LABELS, isTeam, KEY_ENVIRONMENTS, type KeyEnvironment, type KeyHolder } from "@/lib/ai/key-owner";

export const NOBODY = "Nobody";
/** Unique, and both parts can be typed to find someone. */
export const ownerText = ({ name, handle }: KeyHolder) => `${name}, ${handle}`;
/** Who the text in the box means, once it's one of the list. */
export const ownerIn = (owners: KeyHolder[], text: string) => owners.find((owner) => ownerText(owner) === text) ?? null;

const count = (keys: number) => (keys === 1 ? "has a key" : `has ${keys} keys`);
const option = (owner: KeyHolder): ComboboxOption => ({ value: ownerText(owner), hint: [owner.as, owner.keys.length > 0 && count(owner.keys.length)].filter(Boolean).join(", ") });

/** Finds a person by name or GitHub login, or a team by name or cohort. The count stops a second key by accident. */
export function OwnerBox({ owners, text, onText, nobody = false, busy }: { owners: KeyHolder[]; text: string; onText: (text: string) => void; nobody?: boolean; busy: boolean }) {
  const teams = owners.some(isTeam);
  return (
    <Combobox
      label={teams ? "Person or team" : "Person"}
      placeholder="Type a name"
      value={text}
      onChange={onText}
      options={[...(nobody ? [{ value: NOBODY, last: true }] : []), ...owners.map(option)]}
      noMatch={`Nobody by that name. Keys are for fellows, TAs, instructors${teams ? ", staff and teams" : " and staff"}.`}
      readOnly={busy}
    />
  );
}

/** What a team's project uses a key for. Nothing is picked at first, so nobody saves the wrong one unseen. */
export function EnvironmentBox({ value, onPick, busy }: { value: KeyEnvironment | null; onPick: (environment: KeyEnvironment) => void; busy: boolean }) {
  const field = useId();
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={field}>What the team uses it for</Label>
      <Select value={value ?? ""} onValueChange={(next) => onPick(next as KeyEnvironment)} disabled={busy}>
        <SelectTrigger id={field} className="w-full" aria-describedby={`${field}-why`}>
          <SelectValue placeholder="Pick one" />
        </SelectTrigger>
        <SelectContent>
          {KEY_ENVIRONMENTS.map((environment) => (
            <SelectItem key={environment} value={environment}>{ENVIRONMENT_LABELS[environment]}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p id={`${field}-why`} className="text-sm text-muted-foreground">Production is the project&apos;s live site, and staging is where the team tries things first. For trying things on their own computer, each fellow has a key of their own.</p>
    </div>
  );
}

/** Escape closes an open list first, and the dialog after that. */
export function closeListFirst(event: KeyboardEvent) {
  if (document.activeElement?.getAttribute("role") === "combobox" && document.activeElement.getAttribute("aria-expanded") === "true") event.preventDefault();
}
