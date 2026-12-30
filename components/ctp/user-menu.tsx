"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown } from "lucide-react";

import { RoleBadges } from "@/components/ctp/role-badge";
import { UserAvatar, initialsFor } from "@/components/ctp/user-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth/client";
import { forgetChats, hasChats } from "@/lib/brainstorm/forget-chats";
import { leaveWithoutAsking, maySignOut } from "@/lib/homework/ask-before-leaving";
import type { Role } from "@/lib/roles";
import { isOnStaff } from "@/lib/permissions";
import { forgetDrafts, hasDrafts } from "@/lib/team-notes/forget-drafts";

// Header menu for a signed-in user. The server passes the session, so the
// client does not fetch it. Sign out clears the session cookie, then loads
// / so the server renders the sign-in.
export function UserMenu({
  name,
  email,
  image,
  roles,
  publicId,
}: {
  name: string;
  email: string;
  image: string | null;
  roles: readonly Role[];
  publicId: string;
}) {
  const displayName = name.trim() || email;
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  async function signOut() {
    // Before, because nothing can be saved after.
    if (!maySignOut()) return;
    // These stay when the tab closes, so nothing on the page asks about them.
    if (hasChats() && !window.confirm("Signing out deletes your Brainstorm chat and drafts in this browser. Sign out anyway?")) return;
    if (hasDrafts() && !window.confirm("You have a note about a team that isn't saved, and signing out deletes it from this browser. Sign out anyway?")) return;
    setSigningOut(true);
    setSignOutError(null);
    try {
      const { error } = await authClient.signOut();
      if (!error) {
        forgetDrafts();
        forgetChats();
        leaveWithoutAsking();
        window.location.assign("/");
        return;
      }
    } catch {
      // A network failure rejects instead of returning an error. Fall through and show the retry message.
    }
    setSigningOut(false);
    setSignOutError("We could not sign you out. Check your connection and try again.");
  }

  return (
    // It stays open while they sign out. With it closed they could go on typing, and that would go without a question.
    <DropdownMenu open={open} onOpenChange={(next) => !signingOut && setOpen(next)}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 px-2">
          {/* The accessible name is "Account menu for <initials> <name>", so it contains the visible avatar
              initials (WCAG 2.5.3) and the full name once at every width. The avatar is hidden from assistive
              tech here because its image label would repeat the name. The name is visible text at sm and up,
              and a visually hidden copy below sm, where the visible text is hidden. */}
          <span className="sr-only">Account menu for {initialsFor(displayName)} </span>
          <span aria-hidden="true">
            <UserAvatar name={displayName} image={image} size="sm" />
          </span>
          <span className="hidden max-w-40 truncate text-sm font-medium sm:inline">{displayName}</span>
          <span className="sr-only sm:hidden">{displayName}</span>
          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col gap-2 font-normal">
          <span className="truncate text-sm font-medium text-foreground">{displayName}</span>
          <span className="truncate text-xs text-muted-foreground">{email}</span>
          <RoleBadges roles={roles} />
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/me">Your dashboard</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/people/${publicId}`}>Your profile</Link>
        </DropdownMenuItem>
        {roles.includes("EPL_PARTNER") ? (
          <>
            <DropdownMenuItem asChild>
              <Link href="/partner/teams">Your teams</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/partner">Your AI account</Link>
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuItem asChild>
          <Link href="/me/profile">Edit your profile</Link>
        </DropdownMenuItem>
        {isOnStaff({ roles }) ? (
          <DropdownMenuItem asChild>
            <Link href="/admin">Admin</Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        {signOutError ? (
          <p role="alert" className="px-2 py-1.5 text-sm text-destructive">
            {signOutError}
          </p>
        ) : null}
        {/* Keep the menu open on failure so the error and the retry stay visible. */}
        <DropdownMenuItem
          disabled={signingOut}
          onSelect={(event) => {
            event.preventDefault();
            void signOut();
          }}
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
