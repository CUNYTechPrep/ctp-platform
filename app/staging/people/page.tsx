import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { SAMPLE_PEOPLE } from "@/lib/auth/sample-people";
import { requireUser } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { isSample, mayBeSample, SAMPLE_PAGE, SAMPLE_SIGN_IN, samplesOn, testRouterInWords } from "@/lib/staging/samples";

import { SamplePeople } from "../../sign-in/sample-people";

export const metadata: Metadata = { title: "Made-up people | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** Only on staging, for whoever signed in there with GitHub, and for whoever is a made-up person already. */
export default async function StagingPeoplePage() {
  const env = await readRuntimeEnv();
  if (!samplesOn(env) && !isSample(env)) notFound();
  const { user } = await requireUser(SAMPLE_PAGE);
  if (!isSample(env) && !mayBeSample(user)) forbidden();
  return (
    <>
      <PageHeader title="Be a made-up person" description="See the platform as a fellow, a TA, an instructor, an Admin or a partner, to build and test what they see." />
      <div className="max-w-2xl">
        <SamplePeople people={SAMPLE_PEOPLE} action={SAMPLE_SIGN_IN} title="Who do you want to be?" about={`It's a copy of the platform with made-up people only, for up to 8 hours. Everyone on staging uses the same copy, so don't put anything private in it, and no real AI key. No email goes out. ${testRouterInWords(env)}`} />
      </div>
    </>
  );
}
