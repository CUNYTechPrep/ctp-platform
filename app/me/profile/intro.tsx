import Link from "next/link";

/** Under the title of the page. The badges are only there for someone who has that page. */
export function ProfileIntro({ badges }: { badges: boolean }) {
  return (
    <>
      What the platform shows about you, and how you sign in. Visibility decides who can see your profile.
      {badges && <> Pick which badges it shows on <Link href="/me/advancement/badges#on-your-profile" className="text-link underline underline-offset-4">Advancement</Link>.</>}
    </>
  );
}
