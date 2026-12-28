import Link from "next/link";

/** Under the title of the page. The badges are only there for someone who has that page of the dashboard. */
export function ProfileIntro({ badges }: { badges: boolean }) {
  return (
    <>
      What the platform shows about you. Visibility decides who can see it.
      {badges && <> Pick which badges it shows on <Link href="/me/advancement" className="text-link underline underline-offset-4">your dashboard</Link>.</>}
    </>
  );
}
