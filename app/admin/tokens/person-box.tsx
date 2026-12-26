import { Combobox, type ComboboxOption } from "@/components/ctp/combobox";
import type { KeyHolder } from "@/lib/ai/router-keys";

export const NOBODY = "Nobody";
/** Unique, and both parts can be typed to find someone. */
export const personText = ({ name, handle }: KeyHolder) => `${name}, ${handle}`;
/** Who the text in the box means, once it's one of the list. */
export const personIn = (people: KeyHolder[], text: string) => people.find((person) => personText(person) === text) ?? null;

const count = (keys: number) => (keys === 1 ? "has a key" : `has ${keys} keys`);
const option = (person: KeyHolder): ComboboxOption => ({ value: personText(person), hint: [person.as, person.keys.length > 0 && count(person.keys.length)].filter(Boolean).join(", ") });

/** Finds a person by name or GitHub login. The count stops a second key by accident. */
export function PersonBox({ people, text, onText, nobody = false, busy }: { people: KeyHolder[]; text: string; onText: (text: string) => void; nobody?: boolean; busy: boolean }) {
  return (
    <Combobox
      label="Person"
      placeholder="Type a name"
      value={text}
      onChange={onText}
      options={[...(nobody ? [{ value: NOBODY, last: true }] : []), ...people.map(option)]}
      noMatch="Nobody by that name. Keys are for fellows, TAs, instructors and staff."
      readOnly={busy}
    />
  );
}

/** Escape closes an open list first, and the dialog after that. */
export function closeListFirst(event: KeyboardEvent) {
  if (document.activeElement?.getAttribute("role") === "combobox" && document.activeElement.getAttribute("aria-expanded") === "true") event.preventDefault();
}
