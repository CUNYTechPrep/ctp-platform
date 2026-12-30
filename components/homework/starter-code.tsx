import { Download } from "lucide-react";
import Link from "next/link";

import type { Problem } from "@/lib/homework/fellow";

const size = (bytes: number) => (bytes < 1024 ? `${bytes} bytes` : `${Math.round(bytes / 1024).toLocaleString("en-US")} KB`);

const Command = ({ children }: { children: string }) => <code className="mt-1 block overflow-x-auto rounded-md bg-muted px-3 py-2 font-mono text-sm whitespace-pre" role="region" aria-label="Commands to run" tabIndex={0}>{children}</code>;

export type StarterCodeProps = Pick<Problem, "itemId" | "slug" | "starterRepo" | "startsFrom"> & { /** For the preview of a draft. */ versionId?: string; /** "?section=…", for staff with more than one. */ inSection?: string };

/** The code an Interview Prep Task starts from, and how it becomes a repo of their own. A later part says where it was. Nothing when a task has none. */
export function StarterCode({ itemId, slug, starterRepo, startsFrom, versionId, inSection = "" }: StarterCodeProps) {
  if (!starterRepo && !startsFrom) return null;
  return (
    <section aria-labelledby="starter-code" className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 id="starter-code" className="font-heading text-lg font-semibold">Starter code</h2>
      {starterRepo ? (
        <>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <a href={`/api/homework/items/${encodeURIComponent(itemId)}/starter${versionId ? `?version=${encodeURIComponent(versionId)}` : inSection}`} download={`${slug}.zip`} className="inline-flex min-w-0 items-center gap-2 font-medium text-link hover:underline hover:underline-offset-4">
              <Download className="size-4 shrink-0" aria-hidden="true" /> <span className="break-all">Download {slug}.zip</span>
            </a>
            <span className="text-sm text-muted-foreground">{size(starterRepo.bytes)}</span>
          </p>
          <ol className="grid list-decimal gap-3 pl-5 *:min-w-0">
            <li>Unzip it. The folder is a git repo already, so don&apos;t start a new one.</li>
            <li>On GitHub, make a new repo and leave it empty: no README, no license. Make it public, so your TA can open it.</li>
            <li>
              Open the folder in your terminal and push everything, with your own name and repo in the address:
              <Command>{"git remote add origin https://github.com/you/your-repo.git\ngit push -u origin --all"}</Command>
            </li>
            <li>Do your work on a new branch and open a pull request to main. That&apos;s the link you turn in, and it shows only what you changed.</li>
          </ol>
        </>
      ) : (
        <p>
          This part goes on with your code from Week {startsFrom!.week}, <Link href={versionId ? `/admin/homework/${encodeURIComponent(startsFrom!.versionId)}` : `/homework/week/${startsFrom!.week}/${startsFrom!.slug}${inSection}`} className="text-link underline underline-offset-4">{startsFrom!.title}</Link>. Work in the same repo, on a new branch.
        </p>
      )}
    </section>
  );
}
