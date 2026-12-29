import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { SwitchLink } from "@/components/ctp/switch-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Teacher, TrackTeaching } from "@/lib/admin/teaching";
import type { TeachingRole } from "@/lib/teaching";
import type { StaffPerson, TrackStaff } from "@/lib/admin/staff-service";
import { STAFF_ROLE_LABELS, TRACK_LABELS, TRACK_SLUGS, TRACKS, type TrackName } from "@/lib/permissions";

import { ChangeTeacher } from "./track-teaching";
import { AddTrackStaff, RemoveTrackStaff } from "./change-track-staff";

/** Who on staff works with one track, and who decides that. */
export function TrackStaffView({ track, people, teaching, myId, mayChange }: { track: TrackName; people: TrackStaff; teaching: TrackTeaching; myId: string; mayChange: boolean }) {
  const name = TRACK_LABELS[track];
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={`${name} staff`}
        description={`Who manages and teaches ${name.toLowerCase()} fellows, and who can add or remove people here.`}
        actions={
          <Button asChild variant="outline">
            <Link href="/admin">Back to admin</Link>
          </Button>
        }
      />
      <nav aria-label="Tracks" className="flex flex-wrap gap-2">
        {TRACKS.map((each) => (
          <Button key={each} asChild size="sm" variant={each === track ? "secondary" : "outline"} aria-current={each === track ? "page" : undefined}>
            <SwitchLink href={`/admin/tracks/${TRACK_SLUGS[each]}`}>{TRACK_LABELS[each]}</SwitchLink>
          </Button>
        ))}
      </nav>
      <section aria-labelledby="track-staff" className="grid gap-4">
        <div>
          <h2 id="track-staff" className="font-heading text-xl font-semibold">Manage fellows</h2>
          <p className="text-muted-foreground">Badges, router keys, tracks and teams</p>
        </div>
        {mayChange && people.others.some(({ id }) => id !== myId) && <AddTrackStaff track={track} people={people.others.filter(({ id }) => id !== myId)} />}
        <People people={people.staff} nobody={`Nobody manages ${name.toLowerCase()} fellows yet.`} action={mayChange ? (person) => <RemoveTrackStaff track={track} person={person} isSelf={person.id === myId} /> : undefined} />
      </section>
      <section aria-labelledby="track-managers" className="grid gap-4">
        <div>
          <h2 id="track-managers" className="font-heading text-xl font-semibold">Manage staff</h2>
          <p className="text-muted-foreground">Only an Admin can change who&apos;s in this list, on the People page.</p>
        </div>
        <People people={people.managers} nobody="Nobody can do this yet." />
      </section>
      <Teachers track={track} role="INSTRUCTOR" title="Instructors" about="They read every section, publish homework, and manage badges and teams. No router keys." people={teaching.INSTRUCTOR} mayChange={mayChange} />
      <Teachers track={track} role="TA" title="TAs" about="They read every section, and answer in their own." people={teaching.TA} mayChange={mayChange} />
      {teaching.waiting.length > 0 && (
        <section aria-labelledby="track-waiting" className="grid gap-4">
          <div>
            <h2 id="track-waiting" className="font-heading text-xl font-semibold">In a section, without the role</h2>
            <p className="text-muted-foreground">The sections file has a place for them that doesn&apos;t count yet.</p>
          </div>
          <TeacherList people={teaching.waiting} action={mayChange ? (person) => person.id !== myId && <ChangeTeacher track={track} role={person.role} person={person} add /> : undefined} />
        </section>
      )}
    </div>
  );
}

function Teachers({ track, role, title, about, people, mayChange }: { track: TrackName; role: TeachingRole; title: string; about: string; people: Teacher[]; mayChange: boolean }) {
  return (
    <section aria-labelledby={`track-${role}`} className="grid gap-4">
      <div>
        <h2 id={`track-${role}`} className="font-heading text-xl font-semibold">{title}</h2>
        <p className="text-muted-foreground">{about}{mayChange && <> Add someone with Teaching on the <Link href="/admin/people" className="text-link underline underline-offset-4">People page</Link>, or invite them.</>}</p>
      </div>
      {people.length === 0 ? <p className="text-muted-foreground">Nobody yet.</p> : <TeacherList people={people} action={mayChange ? (person) => <ChangeTeacher track={track} role={role} person={person} /> : undefined} />}
    </section>
  );
}

function TeacherList<T extends Teacher>({ people, action }: { people: T[]; action?: (person: T) => React.ReactNode }) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {people.map((person) => (
        <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="font-medium">{person.name}</p>
            <p className="truncate text-sm text-muted-foreground">{person.email}</p>
            <p className="text-sm text-muted-foreground">{person.sections.length > 0 ? person.sections.join(", ") : "Not in a section now"}</p>
          </div>
          {action?.(person)}
        </li>
      ))}
    </ul>
  );
}

function People({ people, nobody, action }: { people: StaffPerson[]; nobody: string; action?: (person: StaffPerson) => React.ReactNode }) {
  if (people.length === 0) return <p className="text-muted-foreground">{nobody}</p>;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {people.map((person) => (
        <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="font-medium">{person.name}</p>
            <p className="truncate text-sm text-muted-foreground">{person.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {person.staffRoles.map((role) => (
              <Badge key={role} variant="outline">{STAFF_ROLE_LABELS[role]}</Badge>
            ))}
            {action?.(person)}
          </div>
        </li>
      ))}
    </ul>
  );
}
