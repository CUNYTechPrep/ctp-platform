import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { KeepSignedIn } from "@/components/ctp/keep-signed-in";
import { NameNotice } from "@/components/ctp/name-notice";
import { SampleNotice } from "@/components/ctp/sample-notice";
import { SiteFooter } from "@/components/ctp/site-footer";
import { SiteHeader } from "@/components/ctp/site-header";
import { SideMenuOfSite } from "@/components/ctp/site-menu";
import { SwitchStatus } from "@/components/ctp/switch-link";
import { UserMenu } from "@/components/ctp/user-menu";
import { ThemeProvider } from "@/components/ctp/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { isInProgram } from "@/lib/auth/program";
import { getSession } from "@/lib/auth/session";
import { runsLocally } from "@/lib/auth/sign-in-options";
import { avatarSrc } from "@/lib/avatars/keys";
import { readRuntimeEnv } from "@/lib/env";
import { siteMenu } from "@/lib/nav/site-menu";
import { isSample } from "@/lib/staging/samples";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "CTP Engineering Platform",
  description: "CUNY Tech Prep engineering platform: core and design system.",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

/**
 * Where the menu is on a wide screen. With `false` it's open on the left, and the bar on top of a page starts beside it.
 * With `true` it's behind the button in the header on every page, and the bar goes from edge to edge.
 */
const MENU_BEHIND_BUTTON: boolean = false;

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await getSession();
  const menu = session && (await siteMenu());
  const showDevHelp = (await runsLocally()) && (await isInProgram());
  const userMenu = session ? (
    <UserMenu
      name={session.user.name}
      email={session.user.email}
      image={avatarSrc(session.profile, session.user.image)}
      roles={session.user.roles}
    />
  ) : undefined;

  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          {/* A page to show in class has data-plain-screen: then there's no menu, no name of whoever is signed in, and the whole width. */}
          <div className="group/screen flex min-h-screen flex-col">
            {MENU_BEHIND_BUTTON && <span hidden data-folds-menu />}
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow-lg"
            >
              Skip to content
            </a>
            <div className="contents group-has-data-plain-screen/screen:hidden">
              <SiteHeader userMenu={userMenu} menu={menu} showDevHelp={showDevHelp} />
            </div>
            {isSample(await readRuntimeEnv()) && <SampleNotice name={session?.user.name ?? null} />}
            <div className="contents group-has-data-plain-screen/screen:hidden">{session && !session.user.name.trim() && <NameNotice />}</div>
            {/* A page with the dark bar has data-top-bar, and the bar starts right under the header (components/ctp/top-bar.tsx). */}
            <div className="container mx-auto flex flex-1 gap-10 px-4 py-8 group-has-data-plain-screen/screen:max-w-none group-has-data-top-bar/screen:pt-0 sm:px-6 lg:px-8">
              {/* A page that needs the width, or has a menu of its own, has data-folds-menu. Then this one is behind the button in the top bar. */}
              {menu && (
                <div className="hidden w-44 shrink-0 group-has-data-top-bar/screen:pt-8 lg:block lg:group-has-data-folds-menu/screen:hidden lg:group-has-data-plain-screen/screen:hidden">
                  <SideMenuOfSite menu={menu} />
                </div>
              )}
              {/* How far to the left the bar goes: to the menu, or to the edge of the screen where there's none beside it. */}
              <main id="main" className={cn("min-w-0 flex-1 [--bar-left:-100vmax]", menu && "lg:[--bar-left:-1.25rem] lg:group-has-data-folds-menu/screen:[--bar-left:-100vmax] lg:group-has-data-plain-screen/screen:[--bar-left:-100vmax]")}>
                {children}
              </main>
            </div>
            <SwitchStatus />
            <div className="contents group-has-data-plain-screen/screen:hidden">
              <SiteFooter showDevHelp={showDevHelp} />
            </div>
          </div>
          {session && session.renews !== null && <KeepSignedIn renews={session.renews} />}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
