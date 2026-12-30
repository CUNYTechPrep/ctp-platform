"use client";

import { useState } from "react";

import { Combobox } from "@/components/ctp/combobox";
import { Button } from "@/components/ui/button";
import { backendName, OWNER_KINDS, ownerMark, ownerText, type Backend, type OwnedBy, type OwnerPerson } from "@/lib/ai/backends";
import { limitAmount } from "@/lib/ai/limit-names";

import { ChangeDialog } from "../change-dialog";

const CTP = "CTP";
const names = new Intl.ListFormat("en", { type: "conjunction" });
/** Unique, and every part can be typed. */
const textOf = ({ name, handle, kind }: OwnerPerson) => [name, OWNER_KINDS[kind], ...(name === handle ? [] : [handle])].join(", ");
const keysOf = (count: number) => (count === 1 ? "1 key goes" : `${count} keys go`);

/** What someone loses who isn't the owner anymore. */
function lost(before: OwnedBy, next: string | null): string | null {
  if (before.kind === "STAFF") return `${before.person.name} isn't its owner anymore. They can only change it if they're an Admin and CTP or a partner owns it.`;
  const partners = before.kind === "PARTNER" ? [before.person.name] : before.kind === "SEVERAL" ? before.people.filter(({ id }) => id !== next).map(({ name }) => name) : [];
  return partners.length > 0 ? `${names.format(partners)} can't see it or set a limit for it anymore.` : null;
}

/** Gives a backend to CTP, to someone on staff or to an EPL partner. */
export function ChangeOwner({ backend, owned, people }: { backend: Backend; owned: OwnedBy; /** Everyone who can own one. */ people: OwnerPerson[] }) {
  const { id, unit, account, ownerLimit } = backend;
  const name = backendName(backend);
  const [text, setText] = useState("");
  const current = "person" in owned ? owned.person : null;
  const others = people.filter((person) => !(person.id === current?.id && person.kind === current.kind));
  const person = others.find((one) => textOf(one) === text);
  const toCtp = text === CTP && owned.kind !== "CTP";
  const keys = account?.keys.length ?? 0;
  const changes = [
    `Owner: ${person ? ownerText({ kind: person.kind, person }) : CTP}. Before: ${ownerText(owned)}`,
    lost(owned, person?.id ?? null),
    ownerLimit !== null && `The owner's limit of ${limitAmount(ownerLimit, unit)} a month goes away`,
    account?.failover && (person || account.partner) && "When it's full, it stops. It doesn't go on with another backend anymore.",
    toCtp && "Admins can change it, and it can be the usual backend for everyone.",
    person?.kind === "STAFF" && `Only ${person.name} can change its limit and its keys. An Admin can only see it and give it another owner.`,
    person?.kind === "PARTNER" && `From today on, ${person.name} sees which fellows and teams of their cohorts use it. They can set a limit too.`,
  ].filter((change) => typeof change === "string");
  return (
    <ChangeDialog
      trigger={<Button variant="outline" size="sm">Change owner<span className="sr-only"> of {name}</span></Button>}
      title={`Change the owner of ${name}`}
      description="A backend has one owner. You see what changes before it's saved."
      url="/api/admin/backend-owners"
      body={toCtp ? { backend: id, owner: { kind: "CTP" }, seen: ownerMark(owned) } : person ? { backend: id, owner: { kind: person.kind, userId: person.id }, seen: ownerMark(owned) } : null}
      done="Owner changed"
      changes={changes}
      more={({ stops = [] }) => [
        stops.length > 0 && `Not in a cohort of the new owner, so their keys go back to the usual backends: ${names.format(stops)}`,
        keys > stops.length && `${keysOf(keys - stops.length)} on using it`,
      ].filter((change) => typeof change === "string")}
      onOpen={() => setText("")}
      link={false}
    >
      {(busy) => <Combobox label="New owner" placeholder="Type a name" value={text} onChange={setText} options={[...(owned.kind === "CTP" ? [] : [{ value: CTP }]), ...others.map((one) => ({ value: textOf(one) }))]} noMatch="Nobody by that name. An owner is CTP, someone on staff, or an EPL partner with an account." readOnly={busy} />}
    </ChangeDialog>
  );
}

/** Stops everything on a backend whose owner left. */
export function TurnOff({ backend }: { backend: Backend }) {
  const name = backendName(backend);
  return (
    <ChangeDialog
      trigger={<Button variant="outline" size="sm">Turn it off<span className="sr-only">, {name}</span></Button>}
      title={`Turn off ${name}?`}
      description="Its limit goes to $0. Give it an owner to use it again, who can then raise the limit."
      url="/api/admin/router-backends"
      body={{ backend: backend.id, set: { limit: 0 } }}
      done="Backend turned off"
      changes={[`Everything on ${name} stops, also the keys that have it as their own`]}
      link={false}
    />
  );
}
