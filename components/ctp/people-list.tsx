import { AppLink } from "@/components/ctp/app-link";
import { UserAvatar } from "@/components/ctp/user-avatar";
import type { PersonToShow } from "@/lib/profiles/people-to-show";

/** People by name, each on a line with their picture. Only a name with a profile that whoever looks may open is a link. */
export function PeopleList({ label, people }: { label: string; people: PersonToShow[] }) {
  return (
    <ul aria-label={label} className="grid gap-2 py-1">
      {people.map(({ name, profile, image }, index) => (
        <li key={profile ?? index} className="flex min-w-0 items-center gap-3">
          {/* The name is right beside it. */}
          <span aria-hidden="true" className="flex shrink-0"><UserAvatar name={name} image={image} /></span>
          {profile ? <AppLink href={profile} className="min-w-0 break-words text-link underline underline-offset-4">{name}</AppLink> : <span className="min-w-0 break-words">{name}</span>}
        </li>
      ))}
    </ul>
  );
}
