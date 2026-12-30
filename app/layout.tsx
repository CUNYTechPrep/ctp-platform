import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { KeepSignedIn } from "@/components/ctp/keep-signed-in";
import { NameNotice } from "@/components/ctp/name-notice";
import { SampleNotice } from "@/components/ctp/sample-notice";
import { SiteFooter } from "@/components/ctp/site-footer";
import { SiteHeader } from "@/components/ctp/site-header";
import { SwitchStatus } from "@/components/ctp/switch-link";
import { UserMenu } from "@/components/ctp/user-menu";
import { ThemeProvider } from "@/components/ctp/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { classPages, isInProgram } from "@/lib/auth/program";
import { getSession } from "@/lib/auth/session";
import { runsLocally } from "@/lib/auth/sign-in-options";
import { avatarSrc } from "@/lib/avatars/keys";
import { readRuntimeEnv } from "@/lib/env";
import { isSample } from "@/lib/staging/samples";

export const metadata: Metadata = {
  title: "CTP Engineering Platform",
  description: "CUNY Tech Prep engineering platform: core and design system.",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await getSession();
  const [inProgram, classes] = await Promise.all([isInProgram(), classPages()]);
  const showDevHelp = inProgram && (await runsLocally());
  const userMenu = session ? (
    <UserMenu
      name={session.user.name}
      email={session.user.email}
      image={avatarSrc(session.profile, session.user.image)}
      roles={session.user.roles}
      publicId={session.profile.publicId}
    />
  ) : undefined;

  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          {/* A page to show in class has data-plain-screen: then there's no menu, no name of whoever is signed in, and the whole width. */}
          <div className="group/screen flex min-h-screen flex-col">
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow-lg"
            >
              Skip to content
            </a>
            <div className="contents group-has-data-plain-screen/screen:hidden">
              <SiteHeader userMenu={userMenu} hasHomework={classes.homework} hasClassDocs={classes.docs} showDevHelp={showDevHelp} isMember={session !== null} hasDirectory={session !== null && !session.user.dropped} />
            </div>
            {isSample(await readRuntimeEnv()) && <SampleNotice name={session?.user.name ?? null} />}
            <div className="contents group-has-data-plain-screen/screen:hidden">{session && !session.user.name.trim() && <NameNotice />}</div>
            <main id="main" className="container mx-auto flex-1 px-4 py-8 group-has-data-plain-screen/screen:max-w-none sm:px-6 lg:px-8">
              {children}
            </main>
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
