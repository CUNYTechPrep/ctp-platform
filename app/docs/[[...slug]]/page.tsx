import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { DocsNav } from "@/components/docs/docs-nav";
import { DocsSearch } from "@/components/docs/docs-search";
import { docsComponents } from "@/components/docs/docs-text";
import { requireProgram } from "@/lib/auth/program";
import { requireUser } from "@/lib/auth/session";
import { loadMenu } from "@/lib/docs/load-menu";
import { source } from "@/lib/docs/source";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = source.getPage((await params).slug);
  return { title: `${page?.data.title ?? "Page not found"} | CTP Engineering Platform` };
}

// The help pages, from content/docs. Everyone signed in can open each one, except the design system. The
// menu and the search show the ones for them (lib/docs/audience.ts).
export default async function DocsPage({ params }: Props) {
  const { slug } = await params;
  await requireUser(["/docs", ...(slug ?? [])].join("/"));
  const page = source.getPage(slug);
  if (!page) notFound();
  // The design system: closed, and not only left out of the menu.
  const isDesign = page.data.for === "program";
  if (isDesign) await requireProgram(page.url);
  const [{ body: Body, toc }, menu] = await Promise.all([page.data.load(), loadMenu()]);
  const groups = menu ?? [];
  const isStart = page.url === "/docs";
  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
      <div className="grid content-start gap-5 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:p-1">
        <DocsSearch />
        <DocsNav menu={groups} current={page.url} sections={isDesign ? toc.filter(({ depth }) => depth === 2) : undefined} />
      </div>
      <article className={isDesign ? "min-w-0 [&>p]:max-w-prose [&>ul]:max-w-prose" : "min-w-0 max-w-3xl [&>ol]:max-w-reading [&>p]:max-w-reading [&>ul]:max-w-reading"}>
        <PageHeader title={page.data.title} className="pb-4" />
        <p className="rounded-lg bg-accent p-4 text-accent-foreground">
          <strong>TL;DR</strong> {page.data.description}
        </p>
        {!isStart && !isDesign && toc.length > 2 && (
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
        <Body components={docsComponents} />
        {isStart &&
          groups.map(({ name, pages }) => {
            const others = pages.filter(({ url }) => url !== page.url);
            return others.length === 0 ? null : (
              <section key={name ?? "start"} aria-label={name ?? "Start here"}>
                <h2 className="mt-8 mb-3 font-heading text-xl font-semibold">{name ?? "Start here"}</h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {others.map(({ url, title, description }) => (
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
          })}
      </article>
    </div>
  );
}
