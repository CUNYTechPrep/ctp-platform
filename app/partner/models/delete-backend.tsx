"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";

import { send } from "./send";

/** Deletes a backend and its key, after a question. */
export function DeleteBackend({ short, name }: { short: string; name: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function remove(): Promise<boolean> {
    setError(null);
    const done = await send("/api/partner/backends", "DELETE", { short });
    if (done.ok) {
      toast.success(`${name} and its key are deleted`);
      router.push("/partner/models");
    } else setError(done.message);
    router.refresh();
    return true;
  }

  return (
    <div className="grid gap-3">
      <div>
        <AskFirst
          name={name}
          title={`Delete ${name}?`}
          body={<><p>Its models stop at once for every fellow who uses them, and the key is deleted from CTP&apos;s router. You can&apos;t undo this.</p><p>To be sure that nobody can ever use the key again, turn it off at your provider too.</p></>}
          doIt="Delete"
          doing="Deleting..."
          trigger={<Button variant="destructive">Delete<span className="sr-only"> {name}</span></Button>}
          onYes={remove}
        />
      </div>
      {error && <p role="alert" className="text-sm font-medium">{error}</p>}
    </div>
  );
}
