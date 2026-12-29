import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { readSignInLink } from "@/lib/auth/sign-in-link";
import { linkStillWorks } from "@/lib/auth/verification";
import { withDb } from "@/lib/db";

import { ConfirmView } from "./confirm-view";
import { LinkOverView } from "./link-over-view";

export const metadata: Metadata = {
  title: "Continue signing in | CTP Engineering Platform",
  robots: { index: false },
};

export const dynamic = "force-dynamic";

/** Where the link in a sign-in email goes. Opening it uses nothing up. */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const link = readSignInLink((name) => params[name]);
  if (!link) redirect("/sign-in?error=INVALID_TOKEN");
  return (await withDb((db) => linkStillWorks(db, link.token))) ? <ConfirmView link={link} /> : <LinkOverView signIn={link.errorCallbackURL} />;
}
