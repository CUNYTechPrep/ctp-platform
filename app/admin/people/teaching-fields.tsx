"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { TRACK_LABELS, TRACKS, type TrackName } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/roles";
import { TEACHING_ROLES, type Teaching, type TeachingRole } from "@/lib/teaching";

const ABOUT: Record<TeachingRole, string> = {
  INSTRUCTOR: "Reads every section of the track, publishes its homework, and manages its fellows' badges and teams.",
  TA: "Reads the work in every section of the track, and answers in their own.",
};

/** The tracks someone is an instructor or a TA of. A box for each, because one person can be both. */
export function TeachingFields({ id, value, onChange, disabled, mayChange, roles = TEACHING_ROLES }: { id: string; value: Teaching; onChange: (value: Teaching) => void; disabled: boolean; mayChange: (track: TrackName, role: TeachingRole) => boolean; roles?: readonly TeachingRole[] }) {
  return (
    <div className="grid gap-4">
      {roles.map((role) => (
        <fieldset key={role} aria-describedby={`${id}-${role}-about`} className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">{ROLE_LABELS[role]}</legend>
          <p id={`${id}-${role}-about`} className="text-sm text-muted-foreground">{ABOUT[role]}</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {TRACKS.map((track) => (
              <div key={track} className="flex items-center gap-2">
                <Checkbox
                  id={`${id}-${role}-${track}`}
                  checked={value[role].includes(track)}
                  disabled={disabled || !mayChange(track, role)}
                  onCheckedChange={(checked) => onChange({ ...value, [role]: checked === true ? [...value[role], track] : value[role].filter((each) => each !== track) })}
                />
                <Label htmlFor={`${id}-${role}-${track}`}>{TRACK_LABELS[track]}</Label>
              </div>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
