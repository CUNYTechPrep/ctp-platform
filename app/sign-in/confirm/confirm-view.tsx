import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { SIGN_IN_LINK_ACTION, type SignInLink } from "@/lib/auth/sign-in-link";

// A plain form, so it also works before the page's scripts have loaded.
export function ConfirmView({ link }: { link: SignInLink }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Finish signing in" description="Your link is ready. It works once, so use it in the browser where you want to be signed in." />
      <form method="post" action={SIGN_IN_LINK_ACTION}>
        {Object.entries(link).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Button type="submit" size="lg">
          Sign in
        </Button>
      </form>
    </div>
  );
}
