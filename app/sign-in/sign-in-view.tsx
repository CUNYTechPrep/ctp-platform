import { PageHeader } from "@/components/ctp/page-header";

import { SignInOptions } from "./sign-in-options";

// The sign-in page's content, without the server-side session check (so it can be
// shown in Storybook). app/sign-in/page.tsx passes in the resolved values.
export function SignInView({ next, errorMessage }: { next: string; errorMessage: string | null }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Sign in"
        description="Choose the option that matches your role. Your role decides which option works for you."
      />
      <SignInOptions next={next} errorMessage={errorMessage} />
    </div>
  );
}
