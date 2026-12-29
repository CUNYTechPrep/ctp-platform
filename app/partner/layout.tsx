import { Suspense, type ReactNode } from "react";

import { BackendTrouble } from "@/components/ctp/backend-trouble";
import { readBrought } from "@/lib/ai/brought-backends";
import { FOR_OWNER, troublesOf } from "@/lib/ai/brought-trouble";
import { routerWith } from "@/lib/ai/create-router-key";
import { getSession } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

/** What's wrong with the backends they brought. Each page checks by itself who may open it, so for anyone else this is empty. */
async function Trouble() {
  const session = await getSession();
  if (!session?.user.roles.includes("EPL_PARTNER")) return null;
  const brought = await readBrought(routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_BROUGHT_TOKEN"), session.user.id);
  const troubles = brought.state === "ok" ? troublesOf(brought.backends) : [];
  return troubles.length > 0 && <div className="mb-8"><BackendTrouble troubles={troubles} words={FOR_OWNER} hrefOf={(short) => `/partner/models/${short}`} /></div>;
}

/** On every page of a partner, so they see it wherever they come in. The page itself doesn't wait for the router. */
export default function PartnerLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={null}><Trouble /></Suspense>
      {children}
    </>
  );
}
