import { AppLink } from "@/components/ctp/app-link";
import { RoleBadges } from "@/components/ctp/role-badge";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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

// One directory entry. Shows the stored avatar only (never the GitHub picture).
export function ProfileCard({ profile }: { profile: ProfileCardData }) {
  return (
    <Card className="h-full transition-colors hover:border-primary/40">
      <CardHeader className="flex flex-row items-center gap-4">
        <UserAvatar name={profile.user.name} image={avatarSrc({ avatarKey: profile.avatarKey })} size="lg" />
        <div className="flex min-w-0 flex-col gap-1">
          <AppLink href={`/people/${profile.publicId}`} className="truncate font-heading text-lg font-semibold hover:underline">
            {profile.user.name}
          </AppLink>
          <RoleBadges roles={profile.user.roles} />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {profile.headline ? <p className="font-medium text-foreground">{profile.headline}</p> : null}
        <p className="text-muted-foreground">
          {[profile.pronouns, profile.location].filter(Boolean).join(" · ") || "\u00a0"}
        </p>
        {profile.skills.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5" aria-label="Skills">
            {profile.skills.slice(0, 4).map((skill) => (
              <li key={skill}>
                <Badge variant="outline">{skill}</Badge>
              </li>
            ))}
            {profile.skills.length > 4 ? <li className="text-muted-foreground">+{profile.skills.length - 4}</li> : null}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
