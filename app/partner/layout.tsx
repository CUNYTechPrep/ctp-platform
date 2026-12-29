import { Suspense, type ReactNode } from "react";

import { BackendTrouble } from "@/components/ctp/backend-trouble";
import { readBrought } from "@/lib/ai/brought-backends";
import { FOR_OWNER } from "@/lib/ai/brought-trouble";
import { routerWith } from "@/lib/ai/create-router-key";
import { loadOwnerTroubles } from "@/lib/ai/partner-models";
import { readKeyUse } from "@/lib/ai/router-usage";
import { getSession, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

/** What's wrong with the backends they brought. Each page checks by itself who may open it, so for anyone else this is empty. */
async function Trouble() {
  const session = await getSession();
  if (!session?.user.roles.includes("EPL_PARTNER")) return null;
  const { id } = session.user;
  const env = await readRuntimeEnv();
  const troubles = await withViewer((_viewer, db) => loadOwnerTroubles(db, id, () => readBrought(routerWith(env, "CLASSROOM_ROUTER_BROUGHT_TOKEN"), id), (routerId) => readKeyUse(env, routerId, fetch, 90)));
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
