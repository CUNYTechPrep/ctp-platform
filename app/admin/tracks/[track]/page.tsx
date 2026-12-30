import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TRACK_PEOPLE } from "@/lib/admin/scope";
import { listStaff, trackStaff } from "@/lib/admin/staff-service";
import { trackTeaching } from "@/lib/admin/teaching";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { can, staffOf, trackFromSlug } from "@/lib/permissions";

import { TrackStaffView } from "./track-staff-view";

export const metadata: Metadata = { title: "Staff and teachers | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// The staff of both tracks can look at both pages. Changing one takes that track's own permission.
export default async function TrackStaffPage({ params }: { params: Promise<{ track: string }> }) {
  const { track: slug } = await params;
  const { user } = await requirePermission(`/admin/tracks/${encodeURIComponent(slug)}`, TRACK_PEOPLE);
  const track = trackFromSlug(slug);
  if (!track) notFound();
  const { staff, teaching } = await withViewer(async (_session, db) => ({ staff: await listStaff(db), teaching: await trackTeaching(db, track) }));
  return <TrackStaffView track={track} people={trackStaff(staff, track)} teaching={teaching} myId={user.id} actor={{ roles: user.roles, staffRoles: user.staffRoles, extraPermissions: user.extraPermissions }} mayChange={can(user, staffOf(track))} />;
}
