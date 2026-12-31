import { AppLink } from "@/components/ctp/app-link";
import { RoleBadges } from "@/components/ctp/role-badge";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { Badge } from "@/components/ui/badge";
import { avatarSrc } from "@/lib/avatars/keys";
import type { Role } from "@/lib/roles";

export type ProfileCardData = {
  publicId: string;
  headline: string | null;
  location: string | null;
  pronouns: string | null;
  avatarKey: string | null;
  skills: string[];
  user: { name: string; roles: readonly Role[] };
};

/** The rest are on the profile, and the card says how many. */
const SKILLS_SHOWN = 4;

// One directory entry. Shows the stored avatar only (never the GitHub picture).
export function ProfileCard({ profile }: { profile: ProfileCardData }) {
  const about = [profile.pronouns, profile.location].filter(Boolean).join(" · ");
  return (
    <div className="flex h-full min-w-0 items-start gap-3.5 rounded-2xl border border-border bg-card px-4.5 py-4 text-card-foreground transition-colors hover:border-primary/40">
      <UserAvatar name={profile.user.name} image={avatarSrc({ avatarKey: profile.avatarKey })} size="lg" className="shrink-0" />
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <AppLink href={`/people/${profile.publicId}`} className="min-w-0 text-lg font-semibold wrap-anywhere hover:underline">
            {profile.user.name}
          </AppLink>
          <RoleBadges roles={profile.user.roles} />
        </div>
        {profile.headline ? <p className="font-medium wrap-anywhere">{profile.headline}</p> : null}
        {about ? <p className="wrap-anywhere text-muted-foreground">{about}</p> : null}
        {profile.skills.length > 0 ? (
          <ul className="flex flex-wrap items-center gap-1.5 pt-1" aria-label="Skills">
            {profile.skills.slice(0, SKILLS_SHOWN).map((skill) => (
              <li key={skill} className="min-w-0">
                <Badge variant="outline" className="wrap-anywhere">{skill}</Badge>
              </li>
            ))}
            {profile.skills.length > SKILLS_SHOWN ? <li className="text-sm text-muted-foreground">+{profile.skills.length - SKILLS_SHOWN} {profile.skills.length - SKILLS_SHOWN === 1 ? "skill" : "skills"}</li> : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
