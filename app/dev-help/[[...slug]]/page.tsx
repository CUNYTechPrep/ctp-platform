import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { DevDocText } from "@/components/dev-help/dev-doc";
import { designComponents } from "@/components/dev-help/design-text";
import { RecordsList } from "@/components/dev-help/records-list";
import { DocsNav } from "@/components/docs/docs-nav";
import { DocsSearch } from "@/components/docs/docs-search";
import { DocsSwitch } from "@/components/docs/docs-switch";
import { requireDevelopmentHelp } from "@/lib/auth/program";
import { designSource } from "@/lib/dev-help/design";
import { DEV_HELP } from "@/lib/dev-help/links";
import { recordsOf } from "@/lib/dev-help/menu";
import { DEV_MENU, DEV_PAGES, findPage, START, type DevHelpPage } from "@/lib/dev-help/pages";
import { loadDocSets } from "@/lib/docs/sets";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug = [] } = await params;
  return { title: `${slug.length === 0 ? START.title : (findPage(slug)?.title ?? "Page not found")} | CTP Engineering Platform` };
}

// The development help: the dev docs in docs/, and the design system. Only when the platform runs on your own
// computer, and a build for a deployed platform doesn't have it at all (scripts/dev-help/plugin.ts).
export default async function DevelopmentHelpPage({ params }: Props) {
  const { slug = [] } = await params;
  await requireDevelopmentHelp([DEV_HELP, ...slug].join("/"));
  const page = findPage(slug);
  if (slug.length > 0 && !page) notFound();
  const design = slug[0] === "design";
  const sets = await loadDocSets();
  const parts = page?.parts.filter(({ depth }) => depth === 2).map(({ id, title }) => ({ url: `#${id}`, title }));
  return (
    <>
    <DocsSwitch sets={sets} current="development" />
    <div data-folds-menu className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
      <div className="grid content-start gap-5 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:p-1">
        <DocsSearch development />
        <DocsNav menu={DEV_MENU} current={page?.url ?? DEV_HELP} sections={parts} development />
      </div>
      <article className={design ? "min-w-0 [&>p]:max-w-prose [&>ul]:max-w-prose" : "min-w-0 max-w-4xl [&>ol]:max-w-reading [&>p]:max-w-reading [&>ul]:max-w-reading"}>
        {page ? design ? <DesignPage slug={slug.slice(1)} page={page} /> : <DocPage page={page} /> : <Start />}
      </article>
    </div>
    </>
  );
}

async function DesignPage({ slug, page }: { slug: string[]; page: DevHelpPage }) {
  const { body: Body } = await (designSource.getPage(slug) ?? notFound()).data.load();
  return (
    <>
      <PageHeader title={page.title} className="pb-4" />
      <p className="rounded-lg bg-accent p-4 text-accent-foreground">
        <strong>TL;DR</strong> {page.description}
      </p>
      <Body components={designComponents} />
    </>
  );
}

function DocPage({ page }: { page: DevHelpPage }) {
  return (
    <>
      <PageHeader title={page.title} className="pb-4" />
      <p className="text-sm text-muted-foreground">
        This is <code className="font-mono">{page.file}</code> in the repo. Change it there.
      </p>
      <DevDocText file={page.file} title={page.title}>
        {page.body}
      </DevDocText>
      {page.file === "docs/adr/README.md" && <RecordsList records={recordsOf(DEV_PAGES)} />}
    </>
  );
}

function Start() {
  return (
    <>
      <PageHeader title={START.title} className="pb-4" />
      <p className="rounded-lg bg-accent p-4 text-accent-foreground">
        <strong>TL;DR</strong> For building the platform. You only see this on your own computer, because the live platform doesn&apos;t have it. How to use the platform is in <Link href="/docs" className="font-medium underline underline-offset-4">Help</Link>.
      </p>
      {DEV_MENU.map(({ name, pages }) => {
        const others = pages.filter(({ url }) => url !== DEV_HELP);
        return others.length === 0 ? null : (
          <section key={name} aria-label={name ?? "Start here"}>
            <h2 className="mt-8 mb-3 font-heading text-xl font-semibold">{name}</h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {others.map(({ url, title }) => (
                <li key={url}>
                  <Link href={url} className="font-medium text-link underline underline-offset-4">
                    {title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
