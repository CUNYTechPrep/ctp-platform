import Link from "next/link";

export function SiteFooter({ showDesign = false }: { /** The link to the design system: for the program, on your own computer. */ showDesign?: boolean }) {
  return (
    <footer className="border-t border-border bg-muted/40">
      <div className="container mx-auto flex flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <p>CUNY Tech Prep, Engineering Platform</p>
        {showDesign && (
          <nav aria-label="Footer" className="flex items-center gap-4">
            <Link href="/docs/design-system" className="hover:text-foreground hover:underline underline-offset-4">
              Design system
            </Link>
          </nav>
        )}
      </div>
    </footer>
  );
}
