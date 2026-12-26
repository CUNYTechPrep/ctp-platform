import type { KeyHolder } from "@/lib/ai/router-keys";

/** The login tells two people with one name apart, and the count stops a second key by accident. */
export function fellowInList({ name, login, keys }: KeyHolder): string {
  return `${login ? `${name} (${login})` : name}${keys.length > 0 ? `, has ${keys.length === 1 ? "a key" : `${keys.length} keys`}` : ""}`;
}
