import { Suspense, type ReactNode } from "react";

import { PartnerTrouble } from "./trouble";

/** On every page of a partner, and on their dashboard, so they see it wherever they come in. The page itself doesn't wait for the router. */
export default function PartnerLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={null}><PartnerTrouble /></Suspense>
      {children}
    </>
  );
}
