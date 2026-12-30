"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ThemeToggle } from "@/components/ctp/theme-toggle";
import { cn } from "@/lib/utils";

/** For everyone who's signed in. */
const DASHBOARD_NAV = { href: "/me", label: "Dashboard" } as const;

/** For everyone who's signed in. */
const DIRECTORY_NAV = { href: "/directory", label: "Directory" } as const;

/** For fellows, TAs and instructors (classPages in lib/auth/program.ts). A fellow who isn't in a section yet reads there what to do about it. */
const HOMEWORK_NAV = { href: "/homework", label: "Homework" } as const;

/** For the same people and the staff of a track: the syllabus, and what their instructors write (lib/class-docs/access.ts). */
const CLASS_DOCS_NAV = { href: "/class-docs", label: "Class docs" } as const;

/** For the program, and only when the platform runs on your own computer. A deployed platform doesn't have those pages. */
const DEV_HELP_NAV = { href: "/dev-help", label: "Development help" } as const;

/** For everyone who's signed in. */
const HELP_NAV = { href: "/docs", label: "Help" } as const;

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  // The code runner belongs to the design system, which is in the development help.
  if (href === DEV_HELP_NAV.href && pathname.startsWith("/design-system/")) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Client component: on a narrow screen the navigation is a Sheet. `userMenu` is the right
// side slot for the signed-in user menu (a server component passed in). Without one there's a
// "Sign in" button.
export function SiteHeader({ userMenu, hasHomework = false, hasClassDocs = false, showDevHelp = false, isMember = false, hasDirectory = isMember }: { userMenu?: ReactNode; hasHomework?: boolean; hasClassDocs?: boolean; showDevHelp?: boolean; /** Signed in. */ isMember?: boolean; /** Not for a fellow who was dropped. */ hasDirectory?: boolean }) {
  const pathname = usePathname();
  const nav = [...(isMember ? [DASHBOARD_NAV] : []), ...(hasHomework ? [HOMEWORK_NAV] : []), ...(hasClassDocs ? [CLASS_DOCS_NAV] : []), ...(hasDirectory ? [DIRECTORY_NAV] : []), ...(isMember ? [HELP_NAV] : []), ...(showDevHelp ? [DEV_HELP_NAV] : [])];

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="container mx-auto flex h-16 items-center gap-2 px-4 sm:gap-4 sm:px-6 lg:px-8">
        {/* Signed out, there's nothing to go to but the sign-in. */}
        {nav.length > 0 && (
          <Sheet>
            <SheetTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation menu">
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72">
              <SheetHeader className="text-left">
                <SheetTitle>Menu</SheetTitle>
                <SheetDescription>Site navigation</SheetDescription>
              </SheetHeader>
              <nav aria-label="Mobile" className="flex flex-col gap-1 px-4 pb-4">
                {nav.map((item) => (
                  <SheetClose key={item.href} asChild>
                    <Link
                      href={item.href}
                      aria-current={isActive(pathname, item.href) ? "page" : undefined}
                      className={cn(
                        "rounded-md px-3 py-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground",
                        isActive(pathname, item.href) && "bg-accent text-accent-foreground",
                      )}
                    >
                      {item.label}
                    </Link>
                  </SheetClose>
                ))}
              </nav>
            </SheetContent>
          </Sheet>
        )}

        {/* The name goes over two or three lines where there's no room for one. The logo has the name in it too, so it isn't read a second time. */}
        <Link href={isMember ? DASHBOARD_NAV.href : "/"} className="flex min-w-0 items-center gap-2 font-heading text-xs leading-tight font-bold tracking-tight min-[360px]:text-sm sm:gap-3 sm:text-base xl:text-lg">
          <img src="/ctp-logo.png" alt="" width={120} height={120} className="size-10 shrink-0 rounded-[4px]" />
          <span>CUNY Tech Prep Platform</span>
        </Link>

        {nav.length > 0 && (
          <nav aria-label="Main" className="hidden shrink-0 items-center lg:flex xl:gap-1">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(pathname, item.href) ? "page" : undefined}
                className={cn(
                  "rounded-md px-2 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground xl:px-3",
                  isActive(pathname, item.href) && "text-foreground",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-2">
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
