"use client";

import { useState } from "react";

import { Combobox } from "@/components/ctp/combobox";
import { Button } from "@/components/ui/button";
import { keyText, type KeyRow } from "@/lib/ai/router-key-rows";

import { ChangeDialog } from "../change-dialog";

const URL = "/api/admin/router-backends";

/** Lets one key use this account for everything on Claude. */
export function GiveKey({ backend, name, keys }: { backend: string; name: string; keys: KeyRow[] }) {
  const [text, setText] = useState("");
  const key = keys.find((one) => keyText(one) === text);
  return (
    <ChangeDialog
      trigger={<Button variant="outline" size="sm" disabled={keys.length === 0}>Add key<span className="sr-only"> to {name}</span></Button>}
      title={`Add a key to ${name}`}
      description="Everything the key does on Claude is then paid from this backend."
      url={URL}
      body={key ? { routerId: key.id, backend } : null}
      done="Key added"
      changes={key ? [`${keyText(key)} uses ${name}`] : []}
      onOpen={() => setText("")}
      link={false}
    >
      {(busy) => <Combobox label="Key" placeholder="Type a name" value={text} onChange={setText} options={keys.map((one) => ({ value: keyText(one), hint: one.code ? "Claude Code" : "Models" }))} noMatch="No key by that name." readOnly={busy} />}
    </ChangeDialog>
  );
}

/** Gives a key back to the usual accounts. */
export function TakeKeyOff({ routerId, keyName, name }: { routerId: string; keyName: string; name: string }) {
  return (
    <ChangeDialog
      trigger={<Button variant="ghost" size="sm">Remove<span className="sr-only"> {keyName} from {name}</span></Button>}
      title={`Remove ${keyName}?`}
      description={`It still works, and uses the same backends as everyone else instead of ${name}.`}
      url={URL}
      body={{ routerId, backend: null }}
      done="Key removed"
      changes={[`${keyName} doesn't use ${name} anymore`]}
      link={false}
    />
  );
}
