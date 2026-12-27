"use client";

import { useFormContext, useWatch } from "react-hook-form";

import { TeachingFields } from "@/app/admin/people/teaching-fields";
import { StaffAccessFields } from "@/app/admin/people/staff-access-fields";
import { accessOf, isEmpty, NO_EXTRAS, teachingOf, type GrantExtras } from "@/lib/invitations/extras";
import { can, staffOf, type StaffAccess, type Who } from "@/lib/permissions";
import type { Role } from "@/lib/roles";
import { isTeachingRole, TEACHING_ROLES, type Teaching } from "@/lib/teaching";

/** What goes with a role in an invitation: the staff roles of someone on staff, and the tracks someone teaches. Nothing for the other roles. */
export function ExtrasFields({ id, role, value, onChange, actor, disabled = false }: { id: string; role: Role; value: GrantExtras; onChange: (value: GrantExtras) => void; actor: Who; disabled?: boolean }) {
  const teaches = isTeachingRole(role);
  if (role !== "STAFF" && !teaches) return null;
  const setAccess = ({ staffRoles, extraPermissions }: StaffAccess) => onChange({ ...value, staffRoles: [...staffRoles], extraPermissions: [...extraPermissions] });
  const setTeaching = ({ INSTRUCTOR, TA }: Teaching) => onChange({ ...value, instructorTracks: INSTRUCTOR, taTracks: TA });
  return (
    <div className="grid gap-6">
      {role === "STAFF" && (
        <section aria-labelledby={`${id}-staff`} className="grid gap-3">
          <h3 id={`${id}-staff`} className="font-medium">Staff roles</h3>
          <StaffAccessFields id={id} value={accessOf(value)} onChange={setAccess} disabled={disabled} />
          {isEmpty(value) && <p role="status" className="text-sm">Nothing is picked, so they&apos;ll only have what everyone on staff has: the admin pages, the list of people and every profile. You can give them more later.</p>}
        </section>
      )}
      <section aria-labelledby={`${id}-teaching`} className="grid gap-3">
        <h3 id={`${id}-teaching`} className="font-medium">{teaches ? "Tracks" : "Teaching (optional)"}</h3>
        <TeachingFields id={id} value={teachingOf(value)} onChange={setTeaching} disabled={disabled} mayChange={(track) => can(actor, staffOf(track))} roles={role === "TA" ? ["TA"] : role === "INSTRUCTOR" ? ["INSTRUCTOR"] : TEACHING_ROLES} />
        <p className="text-sm text-muted-foreground">Their sections come from the sections file. Until they&apos;re in one, this opens nothing.</p>
      </section>
      <p className="text-sm text-muted-foreground">The email and the sign-in page only say the role. You can change this under Sent invitations until they accept.</p>
    </div>
  );
}

/** The same, inside the form for one invitation. */
export function ExtrasInForm({ actor }: { actor: Who }) {
  const { setValue } = useFormContext();
  const [role, staffRoles, extraPermissions, instructorTracks, taTracks] = useWatch({ name: ["role", "staffRoles", "extraPermissions", "instructorTracks", "taTracks"] }) as [Role, GrantExtras["staffRoles"], GrantExtras["extraPermissions"], GrantExtras["instructorTracks"], GrantExtras["taTracks"]];
  return (
    <div className="empty:hidden md:col-span-2">
      <ExtrasFields id="invite" role={role} value={{ ...NO_EXTRAS, staffRoles, extraPermissions, instructorTracks, taTracks }} onChange={(value) => Object.entries(value).forEach(([name, picked]) => setValue(name, picked, { shouldDirty: true }))} actor={actor} />
    </div>
  );
}
