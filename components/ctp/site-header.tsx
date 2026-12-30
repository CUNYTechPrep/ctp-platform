"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { MenuLinks } from "@/components/ctp/site-menu";
import { ThemeToggle } from "@/components/ctp/theme-toggle";
import { currentUrl, type NavLink, type SiteMenu } from "@/lib/nav/links";
import { cn } from "@/lib/utils";

/** For everyone who's signed in. */
const HELP: NavLink = { url: "/docs", title: "Help" };

/** For the program, and only when the platform runs on your own computer. A deployed platform doesn't have those pages. The code runner belongs to the design system, which is in there. */
const DEV_HELP: NavLink = { url: "/dev-help", title: "Development help", also: ["/design-system"] };

// Client component: on a narrow screen the whole menu is a Sheet. `userMenu` is the right
// side slot for the signed-in user menu (a server component passed in). Without one there's a
// "Sign in" button.
export function SiteHeader({ userMenu, menu = null, showDevHelp = false }: { userMenu?: ReactNode; /** Of whoever is signed in (lib/nav/menu.ts). */ menu?: SiteMenu | null; showDevHelp?: boolean }) {
  const pathname = usePathname();
  const top = menu ? [HELP, ...(showDevHelp ? [DEV_HELP] : [])] : [];
  const current = currentUrl(pathname, top);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="container mx-auto flex h-16 items-center gap-2 px-4 sm:gap-4 sm:px-6 lg:px-8">
        {/* Signed out, there's nothing to go to but the sign-in. */}
        {menu && (
          <Sheet>
            <SheetTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="lg:hidden lg:group-has-data-folds-menu/screen:inline-flex" aria-label="Open the menu">
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 overflow-y-auto">
              <SheetHeader className="text-left">
                <SheetTitle>Menu</SheetTitle>
                <SheetDescription>All your pages</SheetDescription>
              </SheetHeader>
              <nav aria-label="All pages" className="-mx-3 pt-4 pb-4">
                <MenuLinks menu={menu} extra={top} wrap={(link) => <SheetClose asChild>{link}</SheetClose>} />
              </nav>
            </SheetContent>
          </Sheet>
        )}

        {/* The name goes over two or three lines where there's no room for one. The logo has the name in it too, so it isn't read a second time. */}
        <Link href={menu ? "/me" : "/"} className="flex min-w-0 items-center gap-2 font-heading text-xs leading-tight font-bold tracking-tight min-[360px]:text-sm sm:gap-3 sm:text-base xl:text-lg">
          <img src="/ctp-logo.png" alt="" width={120} height={120} className="size-10 shrink-0 rounded-[4px]" />
          <span>CUNY Tech Prep Platform</span>
        </Link>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {top.length > 0 && (
            <nav aria-label="Help" className="hidden shrink-0 items-center lg:flex">
              {top.map(({ url, title }) => (
                <Link key={url} href={url} aria-current={url === current ? "page" : undefined} className={cn("rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground", url === current && "text-foreground")}>
                  {title}
                </Link>
              ))}
            </nav>
          )}
          <ThemeToggle />
          {userMenu ?? (
            <Button asChild size="sm">
              <Link href="/sign-in">Sign in</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
