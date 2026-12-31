import { Download } from "lucide-react";

import type { DataFileToRead } from "@/lib/homework/fellow";
import { NOTEBOOK, notebookName } from "@/lib/homework/notebook";

const size = (bytes: number) => (bytes < 1024 ? `${bytes} bytes` : `${Math.round(bytes / 1024).toLocaleString("en-US")} KB`);
const inWords = new Intl.ListFormat("en-US", { type: "conjunction" });
const oneOf = new Intl.ListFormat("en-US", { type: "disjunction" });
const isNotebook = ({ name }: DataFileToRead) => name === NOTEBOOK;
const LINK = "text-link underline underline-offset-4";

/** The notebook and the datasets of a problem, to download, and the Python packages it needs. Nothing when it has none of them. */
export function DataAndPackages({ itemId, slug, versionId, inSection = "", files, packages, hasCode }: { itemId: string; /** The problem's, which its notebook is called by. */ slug: string; /** For the preview of a draft. */ versionId?: string; /** "?section=…", for staff with more than one. */ inSection?: string; files: DataFileToRead[]; packages: string[]; /** There's a code box beside it. */ hasCode: boolean }) {
  if (files.length === 0 && packages.length === 0) return null;
  const data = files.filter((file) => !isNotebook(file));
  const hasNotebook = data.length < files.length;
  const cannot = oneOf.format([hasNotebook && "run a notebook", data.length > 0 && `open ${data.length === 1 ? "this file" : "these files"}`, packages.length > 0 && "use packages"].filter((part) => part !== false));
  return (
    <section aria-labelledby="data" className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 id="data" className="font-heading text-lg font-semibold">{hasNotebook ? (data.length > 0 ? "Notebook and data" : "Notebook") : data.length > 0 ? "Data" : "Packages"}</h2>
      {files.length > 0 && (
        <ul className="grid gap-2">
          {[...files.filter(isNotebook), ...data].map(({ name, bytes }) => {
            const [text, saveAs] = name === NOTEBOOK ? [`Download ${notebookName(slug)}`, notebookName(slug)] : [name, name];
            return (
            <li key={name} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <a href={`/api/homework/items/${encodeURIComponent(itemId)}/data/${encodeURIComponent(name)}${versionId ? `?version=${encodeURIComponent(versionId)}` : inSection}`} download={saveAs} className="inline-flex min-w-0 items-center gap-2 font-medium text-link hover:underline hover:underline-offset-4">
                <Download className="size-4 shrink-0" aria-hidden="true" /> <span className="break-all">{text}</span>
              </a>
              <span className="text-sm text-muted-foreground">{size(bytes)}</span>
            </li>
            );
          })}
        </ul>
      )}
      {hasNotebook && <p>Open the notebook on your own computer, for example in JupyterLab or VS Code.{data.length > 0 && <> Put the data in a folder called <code className="font-mono">data</code> next to it.</>}</p>}
      {hasNotebook && <p className="text-sm text-muted-foreground">Don’t have either? Get <a href="https://jupyter.org/install" target="_blank" rel="noreferrer" className={LINK}>JupyterLab<span className="sr-only"> (opens in a new tab)</span></a> or <a href="https://code.visualstudio.com/download" target="_blank" rel="noreferrer" className={LINK}>VS Code<span className="sr-only"> (opens in a new tab)</span></a>.</p>}
      {packages.length > 0 && <p>This one uses {inWords.format(packages)}.</p>}
      {hasCode && <p className="text-sm text-muted-foreground">The code box on this page can’t {cannot} yet. Run your code on your own computer, and paste it here to turn it in.</p>}
    </section>
  );
}
