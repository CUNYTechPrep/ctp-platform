import { dayInWords, PartnerFrame, Section, type ViewProps } from "../partner-frame";

/** Who uses the account. */
export const PartnerFellowsView = ({ page }: ViewProps<"fellows">) => (
  <PartnerFrame page={page} part="fellows" title="Fellows and teams" description="Which fellows and teams of your cohorts use the account you own.">
    {({ cohorts, fellows, teams, others }) => (
      <>
        <Section id="fellows" title="Fellows who use it" body="They know that you can see their name and how much is used. What each of them spends isn't shown here.">
          {fellows.length > 0 ? (
            <ul aria-labelledby="fellows" className="max-w-xl divide-y divide-border rounded-lg border border-border">
              {fellows.map(({ name, since }, index) => (
                <li key={index} className="flex flex-wrap justify-between gap-x-4 p-3">
                  <span className="font-medium break-words">{name}</span>
                  <span className="text-sm text-muted-foreground">{since ? `Added ${dayInWords(since)}` : "We don't have the date"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{cohorts.length > 0 ? "No fellow of your cohorts uses it right now." : "You see names once CTP connects you to a cohort."}</p>
          )}
          {cohorts.length > 0 && <p className="text-sm text-muted-foreground">You see the fellows and teams of {new Intl.ListFormat("en", { type: "conjunction" }).format(cohorts)}.</p>}
          {others > 0 && <p className="text-sm text-muted-foreground">{others === 1 ? "One more key is" : `${others} more keys are`} with someone who isn&apos;t a fellow or a team of {cohorts.length === 1 ? "that cohort" : "your cohorts"}, like a TA, or with nobody yet.</p>}
        </Section>
        {teams.length > 0 && (
          <Section id="team-keys" title="Teams that use it" body="Their hosted projects use it with a key of the team's own. A team doesn't count as a fellow when we check that enough people used the account.">
            <ul aria-labelledby="team-keys" className="max-w-xl divide-y divide-border rounded-lg border border-border">
              {teams.map(({ name, cohort, since }, index) => (
                <li key={index} className="flex flex-wrap justify-between gap-x-4 p-3">
                  <span className="min-w-0 break-words"><span className="font-medium">{name}</span>, {cohort}</span>
                  <span className="text-sm text-muted-foreground">{since ? `Added ${dayInWords(since)}` : "We don't have the date"}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </>
    )}
  </PartnerFrame>
);
