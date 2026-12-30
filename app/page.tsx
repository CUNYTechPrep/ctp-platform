import { redirect } from "next/navigation";

import { AFTER_SIGN_IN } from "@/lib/auth/redirect";
import { getSession, goOnToCode } from "@/lib/auth/session";
import { signInOptions } from "@/lib/auth/sign-in-options";

import { SignInView } from "./sign-in/sign-in-view";

// There's no home page. Whoever is signed in goes to their dashboard, which asks for the same session, so it never sends them back here.
export default async function StartPage() {
  if (await getSession()) redirect(AFTER_SIGN_IN);
  await goOnToCode(AFTER_SIGN_IN);
  return <SignInView title="CTP Engineering Platform" next={AFTER_SIGN_IN} errorMessage={null} {...await signInOptions()} />;
}
