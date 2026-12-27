import Link from "next/link";

export function SiteFooter({ showDevHelp = false }: { /** The link to the development help: for the program, on your own computer. */ showDevHelp?: boolean }) {
  return (
    <footer className="border-t border-border bg-muted/40">
      <div className="container mx-auto flex flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <p>CUNY Tech Prep, Engineering Platform</p>
        {showDevHelp && (
          <nav aria-label="Footer" className="flex items-center gap-4">
            <Link href="/dev-help" className="hover:text-foreground hover:underline underline-offset-4">
              Development help
            </Link>
          </nav>
        )}
      </div>
    </footer>
  );
}
