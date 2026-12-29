import { Pencil } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SYLLABUS, type ClassPage } from "@/lib/class-docs/parts";

import { DocsFrame, type FrameProps } from "../docs-frame";
import { ClassWords } from "../week-text";

type Props = { frame: FrameProps; page: ClassPage; description: string; text: { body: string; draft: boolean } | null; editHref: string | null; /** Fellows have a page about their own level. */ ownLevel: boolean };

/** The homework guide, the ladder or interview prep. Each is empty until an instructor writes it. */
export function ClassPageView({ frame, page, description, text, editHref, ownLevel }: Props) {
  const edit = editHref && (
    <Button asChild variant="outline">
      <Link href={editHref}>
        <Pencil aria-hidden="true" /> {text ? "Edit this page" : "Write this page"}
      </Link>
    </Button>
  );
  return (
    <DocsFrame {...frame} current={`${SYLLABUS}/${page.slug}`} title={page.title} description={description} actions={edit}>
      <div className="grid gap-5">
        {/* What each level takes is in the app itself, so it isn't copied here. */}
        {page.kind === "LADDER" && ownLevel && (
          <p className="w-fit rounded-lg border border-border bg-card p-4">
            Your own level, and what it takes to move up, is on{" "}
            <Link href="/me/advancement" className="font-medium text-link underline underline-offset-4">
              Advancement
            </Link>
            .
          </p>
        )}
        {text?.draft && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="outline">Draft</Badge> Only the instructors of your track see this.
          </div>
        )}
        {text?.body ? <ClassWords>{text.body}</ClassWords> : <p className="text-muted-foreground">{page.about} Nothing is written here yet. The instructors of your track write this page.</p>}
      </div>
    </DocsFrame>
  );
}
