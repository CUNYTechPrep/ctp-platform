"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { TagInput } from "@/components/ctp/tag-input";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { LIMITS, profileSchema, type ProfileInput } from "@/lib/profiles/validation";
import { PROFILE_VISIBILITIES, VISIBILITY_LABELS, type ProfileVisibility } from "@/lib/profiles/visibility";

export type ProfileEditorValues = ProfileInput;

const sameDetails = (saved: ProfileEditorValues, known: object | undefined) => (Object.keys(saved) as (keyof ProfileEditorValues)[]).every((key) => JSON.stringify(saved[key]) === JSON.stringify((known as Partial<ProfileEditorValues> | undefined)?.[key]));

// The profile form. The same zod schema runs here and in PUT /api/me/profile.
// Server field errors are shown on the field.
// updatedAt is the version of the profile when this page loaded. The save sends it
// back, and the server refuses the save (409) if the profile changed since, for
// example in another tab, so a stale form cannot revert a privacy change.
export function ProfileEditor({ initial, publicId, updatedAt }: { initial: ProfileEditorValues; publicId: string; updatedAt: string }) {
  const router = useRouter();
  const [version, setVersion] = useState(updatedAt);

  const form = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: initial,
    mode: "onTouched",
  });
  const { isDirty } = form.formState;
  useAskBeforeLeaving(() => isDirty);

  // The page refreshes after a picture change, which also changes updatedAt. An untouched
  // form takes the fresh values and version. A form with edits keeps them, and takes the
  // version only when the saved details are still the ones it started from. Otherwise its
  // next save is refused (409) instead of overwriting a change it has not seen.
  useEffect(() => {
    if (!isDirty) form.reset(initial);
    else if (!sameDetails(initial, form.formState.defaultValues)) return;
    setVersion(updatedAt);
    // Only the version identifies new server state; `initial` is a fresh object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updatedAt]);

  async function onSubmit(values: ProfileInput) {
    // A network failure keeps the entered values: the form is not reset, and the user can press Save again.
    let response: Response;
    try {
      response = await fetch("/api/me/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ ...values, expectedUpdatedAt: version }),
      });
    } catch {
      toast.error("The profile was not saved", { description: "Check your connection, then press Save again. Your changes are still here." });
      return;
    }
    const body = (await response.json().catch(() => null)) as
      | { profile?: { updatedAt: string }; message?: string; fieldErrors?: Record<string, string> }
      | null;

    if (response.status === 409) {
      // Nothing was written. Keep the form as it is so the edits can be copied before a reload.
      toast.error("The profile was not saved", { description: body?.message ?? "Reload the page to see the latest version." });
      return;
    }
    if (!response.ok || !body?.profile) {
      for (const [field, message] of Object.entries(body?.fieldErrors ?? {})) {
        if (field in initial) form.setError(field as keyof ProfileInput, { type: "server", message });
      }
      toast.error("The profile was not saved", { description: body?.message ?? "Try again in a moment." });
      return;
    }
    setVersion(body.profile.updatedAt);
    form.reset(values);
    toast.success("Profile saved");
    router.refresh();
  }

  const visibility = form.watch("visibility") as ProfileVisibility;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 gap-6 md:grid-cols-2" noValidate>
        {/* Fields are locked while a save is pending, so edits typed during it cannot be lost by the reset after the save. */}
        <fieldset disabled={form.formState.isSubmitting} className="contents">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem className="md:col-span-2">
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input autoComplete="name" {...field} />
              </FormControl>
              <FormDescription>The name people know you by.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="headline"
          render={({ field }) => (
            <FormItem className="md:col-span-2">
              <FormLabel>Headline</FormLabel>
              <FormControl>
                <Input placeholder="Software engineer" maxLength={LIMITS.headline + 50} {...field} />
              </FormControl>
              <FormDescription>One line that describes you. Up to {LIMITS.headline} characters.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="pronouns"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Pronouns</FormLabel>
              <FormControl>
                <Input placeholder="she/her" autoComplete="off" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="location"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Location</FormLabel>
              <FormControl>
                <Input placeholder="Queens, NY" autoComplete="off" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="bio"
          render={({ field }) => (
            <FormItem className="md:col-span-2">
              <FormLabel>Bio</FormLabel>
              <FormControl>
                <Textarea rows={5} placeholder="What you are working on, what you are looking for." {...field} />
              </FormControl>
              <FormDescription>Up to {LIMITS.bio} characters.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="websiteUrl"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Website</FormLabel>
              <FormControl>
                <Input type="url" inputMode="url" placeholder="https://example.org" autoComplete="url" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="linkedinUrl"
          render={({ field }) => (
            <FormItem>
              <FormLabel>LinkedIn</FormLabel>
              <FormControl>
                <Input type="url" inputMode="url" placeholder="https://www.linkedin.com/in/you" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="githubUrl"
          render={({ field }) => (
            <FormItem>
              <FormLabel>GitHub</FormLabel>
              <FormControl>
                <Input type="url" inputMode="url" placeholder="https://github.com/you" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="skills"
          render={({ field }) => (
            <FormItem className="md:col-span-2">
              <FormLabel>Skills</FormLabel>
              <FormControl>
                <TagInput
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="Type a skill and press Enter"
                  maxTags={LIMITS.skills}
                  maxLength={LIMITS.skill}
                />
              </FormControl>
              <FormDescription>Press Enter or comma after each skill. Up to {LIMITS.skills}.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="visibility"
          render={({ field }) => (
            <FormItem className="md:col-span-2">
              <FormLabel>Who can see your profile</FormLabel>
              <Select onValueChange={field.onChange} value={field.value}>
                <FormControl>
                  <SelectTrigger className="h-auto min-h-9 w-full whitespace-normal text-left md:max-w-lg [&>span]:line-clamp-none">
                    <SelectValue placeholder="Choose who can see this profile" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent className="max-w-[var(--radix-select-trigger-width)]">
                  {PROFILE_VISIBILITIES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {VISIBILITY_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormDescription>
                {visibility === "PRIVATE"
                  ? "Only you and CTP staff can see this profile, and it is not listed in the directory."
                  : visibility === "PLATFORM"
                    ? "Signed-in members can see this profile and find it in the directory."
                    : "Anyone with the link can see this profile, and it is listed in the directory. If you're on a team, the public page of its project shows your name and picture."}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Saving..." : "Save profile"}
          </Button>
          <Button asChild variant="ghost">
            <Link href={`/people/${publicId}`}>View your profile</Link>
          </Button>
        </div>
        </fieldset>
      </form>
    </Form>
  );
}
