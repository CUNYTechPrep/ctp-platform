import Link from "next/link";

import { CLASS_DOCS, type ClassPage } from "@/lib/class-docs/parts";

import { DocsFrame, type FrameProps } from "../docs-frame";
import { ClassWords, DraftNotice } from "../week-text";

type Props = { frame: FrameProps; page: ClassPage; description: string; text: { body: string; draft: boolean } | null; /** Fellows have a page about their own level. */ ownLevel: boolean };

/** The homework guide, the ladder or interview prep. Each is empty until it's in the file of the track. */
export function ClassPageView({ frame, page, description, text, ownLevel }: Props) {
  return (
    <DocsFrame {...frame} current={`${CLASS_DOCS}/${page.slug}`} title={page.title} description={description}>
      <div className="grid gap-5">
        {/* What each level takes is in the app itself, so it isn't copied here. */}
        {page.slug === "ladder" && ownLevel && (
          <p className="w-fit rounded-lg border border-border bg-card p-4">
            Your own level, and what it takes to move up, is on{" "}
            <Link href="/me/advancement" className="font-medium text-link underline underline-offset-4">
              Advancement
            </Link>
            .
          </p>
        )}
        {text?.draft && <DraftNotice />}
        {/* A heading in the text is an h3. */}
        {text?.body && /^#+ /m.test(text.body) && <h2 className="sr-only">What&apos;s on this page</h2>}
        {text?.body ? <ClassWords>{text.body}</ClassWords> : <p className="text-muted-foreground">{page.about} Nothing is written here yet.</p>}
      </div>
    </DocsFrame>
  );
}
