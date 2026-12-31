import { Suspense } from "react";

import { BackendTrouble } from "@/components/ctp/backend-trouble";
import { readBrought } from "@/lib/ai/brought-backends";
import { FOR_OWNER, troublesOf } from "@/lib/ai/brought-trouble";
import { routerWith } from "@/lib/ai/create-router-key";
import { getSession } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

/** What's wrong with the backends they brought. Every page of a partner has it right under its bar, through UnderBar. Each page checks by itself who may open it, so for anyone else this is empty. */
export async function PartnerTrouble() {
  const session = await getSession();
  if (!session?.user.roles.includes("EPL_PARTNER")) return null;
  const brought = await readBrought(routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_BROUGHT_TOKEN"), session.user.id);
  const troubles = brought.state === "ok" ? troublesOf(brought.backends) : [];
  return troubles.length > 0 && <div className="mb-8"><BackendTrouble troubles={troubles} words={FOR_OWNER} hrefOf={(short) => `/partner/models/${short}`} /></div>;
}

/** The page itself doesn't wait for the router. */
export const UnderBar = () => <Suspense fallback={null}><PartnerTrouble /></Suspense>;
