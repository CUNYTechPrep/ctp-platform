"use client";

import { useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { EXTRA_PERMISSIONS, PERMISSIONS, STAFF_ROLE_LABELS, STAFF_ROLE_PERMISSIONS, STAFF_ROLES, type Permission, type StaffAccess, type StaffRole } from "@/lib/permissions";

const ABOUT: Record<StaffRole, string> = {
  ADMIN: "Staff roles, router limits, voices, accounts and the audit log. Not the fellows of a track.",
  WEB_DEV: "Badges, teams and router keys of web dev fellows.",
  DATA_SCIENCE: "Badges, teams and router keys of data science fellows.",
  PROGRAM: "Mentors, alumni and partners.",
  COHORT_MANAGER: "Inviting and adding fellows.",
};

const toggle = <T,>(list: readonly T[], item: T, on: boolean) => (on ? [...list, item] : list.filter((each) => each !== item));

/** The staff roles, and single permissions on top. For someone who has an account, and for an invitation. */
export function StaffAccessFields({ id, value, onChange, disabled, canAdd }: { id: string; value: StaffAccess; onChange: (value: StaffAccess) => void; disabled: boolean; /** Only these can be ticked, for someone's own. */ canAdd?: StaffAccess }) {
  const [startsOpen] = useState(value.extraPermissions.length > 0);
  const fromRoles = new Set(value.staffRoles.flatMap((role) => STAFF_ROLE_PERMISSIONS[role]));
  return (
    <>
      <ul className="flex flex-col gap-3">
        {STAFF_ROLES.map((role) => (
          <li key={role} className="flex items-start gap-3">
            <Checkbox
              id={`staff-${id}-${role}`}
              aria-describedby={`staff-${id}-${role}-about`}
              checked={value.staffRoles.includes(role)}
              disabled={disabled || (canAdd !== undefined && !canAdd.staffRoles.includes(role))}
              onCheckedChange={(checked) => onChange({ ...value, staffRoles: toggle(value.staffRoles, role, checked === true) })}
            />
            <div>
              <Label htmlFor={`staff-${id}-${role}`}>{STAFF_ROLE_LABELS[role]}</Label>
              <p id={`staff-${id}-${role}-about`} className="text-sm text-muted-foreground">{ABOUT[role]}</p>
            </div>
          </li>
        ))}
      </ul>
      <details open={startsOpen || undefined}>
        <summary className="w-fit cursor-pointer rounded-sm text-sm">Add single permissions</summary>
        <ul className="flex flex-col gap-3 pt-3">
          {EXTRA_PERMISSIONS.map((permission: Permission) => {
            const included = fromRoles.has(permission);
            return (
              <li key={permission} className="flex items-start gap-3">
                <Checkbox
                  id={`extra-${id}-${permission}`}
                  checked={included || value.extraPermissions.includes(permission)}
                  disabled={disabled || included || (canAdd !== undefined && !canAdd.extraPermissions.includes(permission))}
                  onCheckedChange={(checked) => onChange({ ...value, extraPermissions: toggle(value.extraPermissions, permission, checked === true) })}
                />
                <Label htmlFor={`extra-${id}-${permission}`} className="leading-snug">
                  {PERMISSIONS[permission]}
                  {included && <span className="font-normal text-muted-foreground"> (from a role)</span>}
                </Label>
              </li>
            );
          })}
        </ul>
      </details>
    </>
  );
}
