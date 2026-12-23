import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type SamplePerson = { email: string; name: string; about: string };

/** Only shown on your own computer or in your own Codespace. A plain form, so it works before the page's code has loaded. */
export function SamplePeople({ people, next }: { people: readonly SamplePerson[]; next: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Try it as a made-up person</CardTitle>
        <CardDescription>You see this because you&apos;re running the platform yourself. It&apos;s never on the real one.</CardDescription>
      </CardHeader>
      <CardContent>
        <form method="post" action="/api/dev/sign-in" className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="next" value={next} />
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
