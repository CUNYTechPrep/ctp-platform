"use client";

import { UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";

/** For someone who signed in by email and has no name yet. Not on the page where they add it. */
export function NameNotice() {
  if (usePathname() === "/me/profile") return null;
  return (
    <div role="region" aria-label="Your name" className="border-b border-border bg-accent text-accent-foreground">
      <div className="container mx-auto flex flex-wrap items-center gap-3 px-4 py-2 text-sm sm:px-6 lg:px-8">
        <UserRound className="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
        <p>You haven&apos;t added your name yet, so people can&apos;t tell who you are.</p>
        <Button asChild size="sm" variant="outline" className="text-foreground">
          <Link href="/me/profile">Add your name</Link>
        </Button>
      </div>
    </div>
  );
}
