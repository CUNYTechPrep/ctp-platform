import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type SamplePerson = { email: string; name: string; about: string };

/** Only shown on your own computer, in your own Codespace, or on staging to whoever signed in there with GitHub. A plain form, so it works before the page's code has loaded. */
export function SamplePeople({ people, next, action = "/api/dev/sign-in", title = "Try it as a made-up person", about = "You see this because you're running the platform yourself. It's never on the real one." }: { people: readonly SamplePerson[]; /** Where they go after it. Staging always starts on the dashboard. */ next?: string; action?: string; title?: string; about?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{about}</CardDescription>
      </CardHeader>
      <CardContent>
        <form method="post" action={action} className="grid gap-3 sm:grid-cols-2">
          {next && <input type="hidden" name="next" value={next} />}
          {people.map(({ email, name, about }) => (
            <Button key={email} type="submit" name="email" value={email} variant="outline" className="h-auto flex-col items-start gap-0.5 py-3 text-left whitespace-normal">
              <span className="font-semibold">{name}</span>
              <span className="text-sm font-normal">{about}</span>
            </Button>
          ))}
        </form>
      </CardContent>
    </Card>
  );
}
