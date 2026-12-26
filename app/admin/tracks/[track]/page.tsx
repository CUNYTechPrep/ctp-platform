import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TRACK_PEOPLE } from "@/lib/admin/scope";
import { listStaff, trackStaff } from "@/lib/admin/staff-service";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { can, staffOf, trackFromSlug } from "@/lib/permissions";

import { TrackStaffView } from "./track-staff-view";

export const metadata: Metadata = { title: "Track staff | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// The staff of both tracks can look at both pages. Changing one takes that track's own permission.
export default async function TrackStaffPage({ params }: { params: Promise<{ track: string }> }) {
  const { track: slug } = await params;
  const { user } = await requirePermission(`/admin/tracks/${encodeURIComponent(slug)}`, TRACK_PEOPLE);
  const track = trackFromSlug(slug);
  if (!track) notFound();
  const people = trackStaff(await withViewer((_session, db) => listStaff(db)), track);
  return <TrackStaffView track={track} people={people} myId={user.id} mayChange={can(user, staffOf(track))} />;
}
