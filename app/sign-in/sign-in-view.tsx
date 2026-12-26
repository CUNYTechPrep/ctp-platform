import { PageHeader } from "@/components/ctp/page-header";

import { SamplePeople, type SamplePerson } from "./sample-people";
import { SignInOptions } from "./sign-in-options";

// The sign-in page's content, without the server-side session check (so it can be
// shown in Storybook). app/sign-in/page.tsx passes in the resolved values.
export function SignInView({ next, errorMessage, samples, turnstileSiteKey }: { next: string; errorMessage: string | null; /** Made-up people to sign in as. Only when you run the platform yourself. */ samples?: readonly SamplePerson[]; /** Without it, the email form has no check. */ turnstileSiteKey?: string }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Sign in"
        description="The platform is for people CTP staff have invited. Choose the option that matches your role."
      />
      {samples && <SamplePeople people={samples} next={next} />}
      <SignInOptions next={next} errorMessage={errorMessage} turnstileSiteKey={turnstileSiteKey} />
    </div>
  );
}
