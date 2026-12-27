"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { backendName, USE_NAMES, USE_ORDER, type Backend, type Use } from "@/lib/ai/backends";
import { keyText, type KeyRow } from "@/lib/ai/router-key-rows";

import { ChangeDialog } from "../change-dialog";
import { PickBox } from "../pick-box";

/** Which account is the one for Claude Code, the fellows' app keys, batches and the platform itself. */
export function EditUses({ accounts, uses, keys, platformKey, platformAccount }: { /** Without the ones that a partner pays for. */ accounts: Backend[]; uses: Record<Use, string>; keys: KeyRow[]; platformKey: string | null; platformAccount: string | null }) {
  const start = { uses, key: platformKey, account: platformAccount };
  const [picked, setPicked] = useState(start);
  const options = accounts.map((one) => ({ value: one.id, text: backendName(one) }));
  const named = (id: string) => options.find(({ value }) => value === id)?.text ?? backendName({ id });
  // The platform asks for text, which a key for Claude Code can't do. A key that someone has isn't the platform's.
  const forPlatform = keys.filter((key) => key.id === platformKey || (!key.code && key.works && key.who === null));
  const keyName = (id: string) => { const key = keys.find((one) => one.id === id); return key ? keyText(key) : id; };

  const changed = USE_ORDER.filter((use) => picked.uses[use] !== uses[use]);
  const account = picked.key ? picked.account : null;
  const platform = picked.key !== null && (picked.key !== platformKey || account !== platformAccount);
  const body = { ...(changed.length > 0 ? { uses: Object.fromEntries(changed.map((use) => [use, picked.uses[use]])) } : {}), ...(platform ? { platform: { routerId: picked.key, backend: account } } : {}) };
  const changes = [
    ...changed.map((use) => `${USE_NAMES[use]}: ${named(picked.uses[use])}`),
    ...(platform ? [`The platform's own key is ${keyName(picked.key!)}, on ${account ? named(account) : "the backend of the fellows' app keys"}`] : []),
    ...(platform && platformKey && picked.key !== platformKey ? [`${keyName(platformKey)} goes back to the usual backend`] : []),
  ];

  return (
    <ChangeDialog
      trigger={<Button variant="outline" disabled={accounts.length === 0}>Change</Button>}
      title="What uses which backend"
      description="A change is for new requests. Claude Code forgets what it was thinking when it moves, and nothing else is lost. A batch that's running stays where it is."
      url="/api/admin/router-backends"
      body={Object.keys(body).length > 0 ? body : null}
      done="Accounts saved"
      changes={changes}
      onOpen={() => setPicked(start)}
      link={false}
    >
      {(busy) => (
        <>
          {USE_ORDER.map((use) => (
            <PickBox key={use} id={`use-${use}`} label={USE_NAMES[use]} value={picked.uses[use]} onChange={(id) => id && setPicked((all) => ({ ...all, uses: { ...all.uses, [use]: id } }))} options={options} busy={busy} />
          ))}
          <PickBox id="platform-key" label="Which key is the platform's own" about="The one the platform uses for hints, the interviewer and other help. Only one that nobody has. Then nobody can pause it or turn it off, until you pick another one. The platform's settings stay as they are." value={picked.key} onChange={(key) => setPicked((all) => ({ ...all, key }))} none={platformKey === null ? "Not picked" : undefined} options={forPlatform.map((key) => ({ value: key.id, text: keyText(key) }))} busy={busy} />
          {picked.key && <PickBox id="platform-account" label="The platform's own key" value={picked.account} onChange={(id) => setPicked((all) => ({ ...all, account: id }))} none="Same as the fellows' app keys" options={options} busy={busy} />}
        </>
      )}
    </ChangeDialog>
  );
}
