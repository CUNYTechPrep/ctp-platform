"use client";

import { useFormContext, useWatch } from "react-hook-form";

import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NO_EXTRAS } from "@/lib/invitations/extras";
import { EXPIRY_DEFAULT_DAYS, EXPIRY_MAX_DAYS } from "@/lib/invitations/schema";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/roles";
import { isTeachingRole } from "@/lib/teaching";

const NONE = "none";

export type Option = { id: string; name: string };

// What an invitation gives: role, end date, cohort and organization. Used by the
// form for one person and the one for a CSV file, inside their <Form>.
export function GrantFields({ cohorts, organizations, gives = ROLES }: { cohorts: Option[]; organizations: Option[]; /** The roles they can pick from. */ gives?: readonly Role[] }) {
  const { setValue } = useFormContext();
  // Staff pick a partner's cohorts on the Cohorts page, because they decide whose names the partner sees.
  // Sections say which cohort an instructor or a TA is in.
  const noCohort = (role: Role) => role === "EPL_PARTNER" || isTeachingRole(role);
  const hidesCohort = noCohort(useWatch({ name: "role" }));
  return (
    <>
      <FormField
        name="role"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Role</FormLabel>
            <Select
              value={field.value ?? ""}
              onValueChange={(role) => {
                field.onChange(role);
                if (noCohort(role as Role)) setValue("cohortId", "");
                // What goes with one role isn't for the next one.
                for (const [name, value] of Object.entries(NO_EXTRAS)) setValue(name, value);
              }}
            >
              <FormControl>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose a role" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {gives.map((role) => (
                  <SelectItem key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        name="expiresInDays"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Expires after (days)</FormLabel>
            <FormControl>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={EXPIRY_MAX_DAYS}
                name={field.name}
                ref={field.ref}
                onBlur={field.onBlur}
                value={Number.isNaN(field.value) ? "" : field.value}
                onChange={(event) => field.onChange(event.target.valueAsNumber)}
              />
            </FormControl>
            <FormDescription>Default {EXPIRY_DEFAULT_DAYS} days, up to {EXPIRY_MAX_DAYS}.</FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
      {!hidesCohort && (
        <FormField
          name="cohortId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Cohort (optional)</FormLabel>
              <Select onValueChange={(value) => field.onChange(value === NONE ? "" : value)} value={field.value || NONE}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="No cohort" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value={NONE}>No cohort</SelectItem>
                  {cohorts.map((cohort) => (
                    <SelectItem key={cohort.id} value={cohort.id}>
                      {cohort.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
      )}
      <FormField
        name="organizationId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Organization (optional)</FormLabel>
            <Select onValueChange={(value) => field.onChange(value === NONE ? "" : value)} value={field.value || NONE}>
              <FormControl>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="No organization" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value={NONE}>No organization</SelectItem>
                {organizations.map((org) => (
                  <SelectItem key={org.id} value={org.id}>
                    {org.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}
