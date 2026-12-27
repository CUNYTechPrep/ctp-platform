import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { OwnTeam } from "@/lib/teams/service";
import { PARTNER_SEES } from "@/lib/teams/teams";

/** The teams of whoever looks, with who else is on them. Staff change them. */
export function OwnTeams({ teams }: { teams: OwnTeam[] }) {
  return (
    <section aria-labelledby="teams" className="grid gap-3">
      <h2 id="teams" className="scroll-mt-20 font-heading text-xl font-semibold">{teams.length === 1 ? "Your team" : "Your teams"}</h2>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {teams.map(({ id, name, cohort, section, project, projectUrl, others, partners }) => (
          <Card key={id}>
            <CardHeader>
              <CardTitle><h3>{name}</h3></CardTitle>
              <CardDescription>{[cohort, section].filter(Boolean).join(", ")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {(project || projectUrl) && <p className="break-words">{project || "Your project"}{projectUrl && <> <a href={projectUrl} target="_blank" rel="noreferrer" className="text-link underline underline-offset-4">Open it<span className="sr-only"> in a new tab</span></a></>}</p>}
              <p>{others.length === 0 ? "Nobody else is on it yet." : `With ${new Intl.ListFormat("en").format(others)}.`}</p>
              {partners.length > 0 && <p>EPL {partners.length === 1 ? "partner" : "partners"}: {new Intl.ListFormat("en").format(partners)}. They see {PARTNER_SEES}.</p>}
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
