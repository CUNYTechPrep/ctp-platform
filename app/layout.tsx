import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { NameNotice } from "@/components/ctp/name-notice";
import { SiteFooter } from "@/components/ctp/site-footer";
import { SiteHeader } from "@/components/ctp/site-header";
import { UserMenu } from "@/components/ctp/user-menu";
import { ThemeProvider } from "@/components/ctp/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { getSession, withViewer } from "@/lib/auth/session";
import { avatarSrc } from "@/lib/avatars/keys";
import { loadHomeworkViewer } from "@/lib/homework/access";
import type { Role } from "@/lib/roles";

export const metadata: Metadata = {
  title: "CTP Engineering Platform",
  description: "CUNY Tech Prep engineering platform: core and design system.",
};

/** Who gets the Homework link. What they see there depends on their section. */
const HOMEWORK_ROLES = new Set<Role>(["FELLOW", "STAFF"]);

/** Alumni, mentors and partners only get it when they look after a section now. */
async function hasHomework(role: Role): Promise<boolean> {
  if (HOMEWORK_ROLES.has(role)) return true;
  if (role === "GUEST") return false;
  return withViewer(async (session, db) => session !== null && (await loadHomeworkViewer(db, session.user)).places.length > 0);
}

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await getSession();
  const showHomework = session !== null && (await hasHomework(session.user.role));
  const userMenu = session ? (
    <UserMenu
      name={session.user.name}
      email={session.user.email}
      image={avatarSrc(session.profile, session.user.image)}
      role={session.user.role}
      publicId={session.profile.publicId}
    />
  ) : undefined;

  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <div className="flex min-h-screen flex-col">
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow-lg"
            >
              Skip to content
            </a>
            <SiteHeader userMenu={userMenu} showHomework={showHomework} showHelp={session !== null && session.user.role !== "GUEST"} />
            {session && !session.user.name.trim() && <NameNotice />}
            <main id="main" className="container mx-auto flex-1 px-4 py-8 sm:px-6 lg:px-8">
              {children}
            </main>
            <SiteFooter />
          </div>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
