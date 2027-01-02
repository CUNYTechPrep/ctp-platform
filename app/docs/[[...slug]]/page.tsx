import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { DocsNav } from "@/components/docs/docs-nav";
import { DocsSearch } from "@/components/docs/docs-search";
import { DocsSwitch } from "@/components/docs/docs-switch";
import { docsComponents } from "@/components/docs/docs-text";
import { requireUser } from "@/lib/auth/session";
import { loadMenu } from "@/lib/docs/load-menu";
import { mayOpen, type MenuPage } from "@/lib/docs/menu";
import { loadDocSets } from "@/lib/docs/sets";
import { source } from "@/lib/docs/source";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug?: string[] }> };

const POLICIES = "/docs/policies";

/** Links to some pages, with what each is about. Nothing without pages. */
const Cards = ({ name, pages }: { name: string; pages: readonly MenuPage[] }) =>
  pages.length > 0 && (
    <section aria-label={name}>
      <h2 className="mt-8 mb-3 font-heading text-xl font-semibold">{name}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {pages.map(({ url, title, description }) => (
          <li key={url} className="rounded-lg border border-border bg-card p-4 text-card-foreground">
            <Link href={url} className="font-semibold text-link underline underline-offset-4">
              {title}
            </Link>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </li>
        ))}
      </ul>
    </section>
  );

/** The page at this address, or undefined when there's none for this reader. */
async function pageAt(slug: string[] | undefined) {
  const page = source.getPage(slug);
  return page && mayOpen({ url: page.url, for: page.data.for }, await loadMenu()) ? page : undefined;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await pageAt((await params).slug);
  return { title: `${page?.data.title ?? "Page not found"} | CTP Engineering Platform` };
}

// The help pages, from content/docs. Everyone signed in can open each one, except
// the ones for `program`. The menu and the search show the ones for them (lib/docs/audience.ts).
export default async function DocsPage({ params }: Props) {
  const { slug } = await params;
  await requireUser(["/docs", ...(slug ?? [])].join("/"));
  // It was called Brainstorm before.
  if (slug?.join("/") === "brainstorm") redirect("/docs/planning");
  const page = await pageAt(slug);
  if (!page) notFound();
  const [{ body: Body, toc }, menu, sets] = await Promise.all([page.data.load(), loadMenu(), loadDocSets()]);
  const groups = menu ?? [];
  const isStart = page.url === "/docs";
  return (
    <>
    <DocsSwitch sets={sets} current="help" />
    <div data-folds-menu className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
      <div className="grid content-start gap-5 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:p-1">
        <DocsSearch />
        <DocsNav menu={groups} current={page.url} />
      </div>
      <article className="min-w-0 max-w-3xl [&>ol]:max-w-reading [&>p]:max-w-reading [&>ul]:max-w-reading">
        <PageHeader title={page.data.title} className="pb-4" />
        <p className="rounded-lg bg-accent p-4 text-accent-foreground">
          <strong>TL;DR</strong> {page.data.description}
        </p>
        {!isStart && toc.length > 2 && (
          <nav aria-label="On this page" className="my-5">
            <p className="text-sm font-semibold">On this page</p>
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {toc.map(({ url, title }) => (
                <li key={url}>
                  <a href={url} className="text-link underline underline-offset-4">
                    {title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {page.url === POLICIES && <Cards name="Conduct, class and AI" pages={groups.find(({ pages }) => pages.some(({ url }) => url === page.url))?.pages.filter(({ url }) => url !== page.url) ?? []} />}
        <Body components={docsComponents} />
        {isStart &&
          groups.map(({ name, pages }) => <Cards key={name ?? "start"} name={name ?? "Start here"} pages={pages.filter(({ url }) => url !== page.url)} />)}
      </article>
    </div>
    </>
  );
}
