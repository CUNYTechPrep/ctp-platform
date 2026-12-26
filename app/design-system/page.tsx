import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, Info, Inbox, Mail, Plus, Users } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadge } from "@/components/ctp/role-badge";
import { RouteList, RouteStop } from "@/components/ctp/route-list";
import { ThemeToggle } from "@/components/ctp/theme-toggle";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireProgram } from "@/lib/auth/program";
import { ACCOUNT_ROLES, ROLE_LABELS, type AccountRole } from "@/lib/roles";
import { CodeEditorDemo } from "./code-editor-demo";
import { DialogDemo, DropdownDemo, SheetDemo, ToastDemo, TooltipDemo } from "./overlays";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = {
  title: "Design system | CTP Engineering Platform",
  description: "Tokens, typography and components used across the CTP engineering platform.",
};

// Literal class names on purpose: Tailwind only generates classes it can read
// in full, so swatches must not build them from a variable.
const COLOR_SWATCHES = [
  { name: "background", className: "bg-background" },
  { name: "card", className: "bg-card" },
  { name: "popover", className: "bg-popover" },
  { name: "muted", className: "bg-muted" },
  { name: "secondary", className: "bg-secondary" },
  { name: "accent", className: "bg-accent" },
  { name: "foreground", className: "bg-foreground" },
  { name: "primary", className: "bg-primary" },
  { name: "primary-hover", className: "bg-primary-hover" },
  { name: "primary-foreground", className: "bg-primary-foreground" },
  { name: "highlight", className: "bg-highlight" },
  { name: "ring", className: "bg-ring" },
  { name: "border", className: "bg-border" },
  { name: "destructive", className: "bg-destructive" },
  { name: "success", className: "bg-success" },
  { name: "warning", className: "bg-warning" },
  { name: "info", className: "bg-info" },
  { name: "link", className: "bg-link" },
  { name: "sidebar", className: "bg-sidebar" },
  { name: "chart-1", className: "bg-chart-1" },
  { name: "chart-2", className: "bg-chart-2" },
  { name: "chart-3", className: "bg-chart-3" },
  { name: "chart-4", className: "bg-chart-4" },
  { name: "chart-5", className: "bg-chart-5" },
] as const;

const ROLE_SWATCHES: Record<AccountRole, { token: string; className: string }> = {
  FELLOW: { token: "role-fellow", className: "bg-role-fellow text-role-fellow-foreground" },
  MENTOR: { token: "role-mentor", className: "bg-role-mentor text-role-mentor-foreground" },
  ALUMNI: { token: "role-alumni", className: "bg-role-alumni text-role-alumni-foreground" },
  STAFF: { token: "role-staff", className: "bg-role-staff text-role-staff-foreground" },
  EPL_PARTNER: { token: "role-epl-partner", className: "bg-role-epl-partner text-role-epl-partner-foreground" },
};

// A 1x1 SVG as a data URI, so the avatar image path is shown without any network request.
const SAMPLE_IMAGE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><rect width='10' height='10' fill='%23f59e0b'/></svg>";

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-24 flex-col gap-6 border-t border-border pt-10">
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="font-heading text-2xl font-semibold">
          {title}
        </h2>
        {description ? <p className="text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Swatch({ name, className }: { name: string; className: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className={`h-16 rounded-md border border-border ${className}`} />
      <div className="text-sm">
        <p className="font-medium">{name}</p>
        <p className="font-mono text-xs text-muted-foreground">--{name}</p>
      </div>
    </div>
  );
}

function RoleSwatch({ role }: { role: AccountRole }) {
  const swatch = ROLE_SWATCHES[role];
  return (
    <div className="flex flex-col gap-2">
      <div className={`flex h-16 items-end rounded-md p-2 ${swatch.className}`}>
        <span className="text-sm font-medium">Aa</span>
      </div>
      <div className="text-sm">
        <p className="font-medium">{ROLE_LABELS[role]}</p>
        <p className="font-mono text-xs text-muted-foreground">--{swatch.token}</p>
      </div>
    </div>
  );
}

export default async function DesignSystemPage() {
  await requireProgram("/design-system");
  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title="Design system"
        description="Tokens, type, components and CTP pieces. Every colour here comes from a CSS variable in app/globals.css."
        actions={<ThemeToggle />}
      />

      <Section id="colors" title="Colour tokens" description="Light and dark values are defined in app/globals.css. Contrast ratios are in docs/design-system.md.">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {COLOR_SWATCHES.map((swatch) => (
            <Swatch key={swatch.name} name={swatch.name} className={swatch.className} />
          ))}
        </div>
        <h3 className="font-heading text-lg font-semibold">Role colours</h3>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
          {ACCOUNT_ROLES.map((role) => (
            <RoleSwatch key={role} role={role} />
          ))}
        </div>
      </Section>

      <Section id="typography" title="Typography" description="Outfit for headings, Inter for body text, JetBrains Mono for code. All are bundled, not loaded from a CDN.">
        <div className="flex flex-col gap-4">
          <p className="font-heading text-5xl font-semibold tracking-tight">Display 48</p>
          <p className="font-heading text-4xl font-semibold tracking-tight">Heading 1 · 36</p>
          <p className="font-heading text-3xl font-semibold">Heading 2 · 30</p>
          <p className="font-heading text-2xl font-semibold">Heading 3 · 24</p>
          <p className="font-heading text-xl font-semibold">Heading 4 · 20</p>
          <p className="text-lg">Lead paragraph · 18. Fellows learn software engineering with mentors and alumni.</p>
          <p className="text-base">Body · 16. The quick brown fox jumps over the lazy dog.</p>
          <p className="text-sm text-muted-foreground">Small muted text · 14. Used for descriptions and hints.</p>
          <p className="font-mono text-sm">Code · 14. if (left !== right) return 0;</p>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Caption · 12, uppercase</p>
        </div>
      </Section>

      <Section id="buttons" title="Buttons">
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Default</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="link">Link</Button>
            <Button variant="destructive">Destructive</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm">Small</Button>
            <Button size="default">Default size</Button>
            <Button size="lg">Large</Button>
            <Button size="icon" aria-label="Add item">
              <Plus />
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled>Disabled</Button>
            <Button variant="outline" disabled>
              Disabled outline
            </Button>
            <Button>
              <Mail />
              With icon
            </Button>
            <Button variant="secondary">
              Add member
              <Plus />
            </Button>
          </div>
        </div>
      </Section>

      <Section id="forms" title="Form controls" description="Validated with react-hook-form and zod. Submit with empty or invalid fields to see messages.">
        <Card>
          <CardContent className="pt-6">
            <ProfileForm />
          </CardContent>
        </Card>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="ds-plain">Plain input (no form)</Label>
            <Input id="ds-plain" placeholder="Type here" />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="ds-disabled">Disabled input</Label>
            <Input id="ds-disabled" placeholder="Not editable" disabled />
          </div>
        </div>
      </Section>

      <Section id="code-editor" title="Code editor" description="The code box from the homework. Try it: nothing you type here is saved.">
        <CodeEditorDemo />
        <Button asChild variant="outline" className="self-start">
          <Link href="/design-system/code-runner">Run code in the code runner</Link>
        </Button>
      </Section>

      <Section id="cards" title="Cards">
        <div className="grid gap-6 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Fellow cohort</CardTitle>
              <CardDescription>Spring 2027 · 24 fellows</CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">Cards group related content with a header, body and footer.</CardContent>
            <CardFooter>
              <Button variant="outline" size="sm">
                View cohort
              </Button>
            </CardFooter>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Pending invitations</CardTitle>
              <CardDescription>Sent by staff</CardDescription>
            </CardHeader>
            <CardContent>
              <Badge variant="secondary">3 waiting</Badge>
            </CardContent>
          </Card>
          <Card className="border-highlight">
            <CardHeader>
              <CardTitle>Demo night</CardTitle>
              <CardDescription>Highlighted with the yellow accent</CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">Use the highlight token for one callout per view.</CardContent>
          </Card>
        </div>
      </Section>

      <Section id="badges" title="Badges and role badges">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>Default</Badge>
            <Badge variant="secondary">Secondary</Badge>
            <Badge variant="outline">Outline</Badge>
            <Badge variant="destructive">Destructive</Badge>
            <Badge variant="outline" className="border-transparent shadow bg-success text-success-foreground">Success</Badge>
            <Badge variant="outline" className="border-transparent shadow bg-warning text-warning-foreground">Warning</Badge>
            <Badge variant="outline" className="border-transparent shadow bg-info text-info-foreground">Info</Badge>
            <Badge variant="outline" className="border-transparent shadow bg-highlight text-highlight-foreground">Highlight</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ACCOUNT_ROLES.map((role) => (
              <RoleBadge key={role} role={role} />
            ))}
          </div>
        </div>
      </Section>

      <Section id="route-list" title="Route line" description="Steps in order, like a week's homework. A stop fills in once it's done, and the row says so in words too.">
        <RouteList>
          <RouteStop done>
            <span className="flex-1">The longest name on the list</span>
            <Badge variant="secondary">Done</Badge>
          </RouteStop>
          <RouteStop>
            <span className="flex-1">Holding a library book</span>
            <Badge variant="outline">Not started</Badge>
          </RouteStop>
        </RouteList>
      </Section>

      <Section id="avatars" title="Avatars" description="Initials are the fallback when there is no image or the image cannot load.">
        <div className="flex flex-wrap items-end gap-6">
          <UserAvatar name="Ada Lovelace" size="sm" />
          <UserAvatar name="Grace Hopper" size="md" />
          <UserAvatar name="Katherine Johnson" size="lg" />
          <UserAvatar name="Margaret Hamilton" size="xl" />
          <UserAvatar name="Single" size="md" />
          <Avatar className="size-12">
            <AvatarImage src={SAMPLE_IMAGE} alt="Sample image avatar" />
            <AvatarFallback>IM</AvatarFallback>
          </Avatar>
        </div>
      </Section>

      <Section id="alerts" title="Alerts">
        <div className="grid gap-4">
          <Alert>
            <Info aria-hidden="true" />
            <AlertTitle>Heads up</AlertTitle>
            <AlertDescription>Default alert for neutral information.</AlertDescription>
          </Alert>
          <Alert className="border-success/40 text-success [&>svg]:text-success">
            <Info aria-hidden="true" />
            <AlertTitle>Saved</AlertTitle>
            <AlertDescription className="text-foreground">Success styling built from the success token.</AlertDescription>
          </Alert>
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertTitle>Something failed</AlertTitle>
            <AlertDescription>Destructive alert for errors that need action.</AlertDescription>
          </Alert>
        </div>
      </Section>

      <Section id="tabs" title="Tabs">
        <Tabs defaultValue="overview" className="w-full">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="members">Members</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="text-sm text-muted-foreground">
            Overview content for the selected cohort.
          </TabsContent>
          <TabsContent value="members" className="text-sm text-muted-foreground">
            Member list would appear here.
          </TabsContent>
          <TabsContent value="settings" className="text-sm text-muted-foreground">
            Settings would appear here.
          </TabsContent>
        </Tabs>
      </Section>

      <Section id="table" title="Table">
        <Table>
          <TableCaption>Sample people list (static data)</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="text-right">Cohort</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="font-medium">Ada Lovelace</TableCell>
              <TableCell>
                <RoleBadge role="FELLOW" />
              </TableCell>
              <TableCell className="text-right">Spring 2027</TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-medium">Grace Hopper</TableCell>
              <TableCell>
                <RoleBadge role="MENTOR" />
              </TableCell>
              <TableCell className="text-right">Spring 2027</TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-medium">Katherine Johnson</TableCell>
              <TableCell>
                <RoleBadge role="EPL_PARTNER" />
              </TableCell>
              <TableCell className="text-right">Partner</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Section>

      <Section id="overlays" title="Dialog, sheet, menu, tooltip and toast" description="Each trigger opens a shadcn/ui primitive. Escape closes overlays.">
        <div className="flex flex-wrap items-center gap-3">
          <DialogDemo />
          <SheetDemo />
          <DropdownDemo />
          <TooltipDemo />
          <ToastDemo />
        </div>
      </Section>

      <Section id="skeletons" title="Skeletons">
        <div className="flex items-center gap-4">
          <Skeleton className="size-12 rounded-full" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
      </Section>

      <Section id="empty" title="Empty state">
        <EmptyState
          icon={<Inbox aria-hidden="true" />}
          title="No invitations yet"
          body="When staff send an invitation, it appears here with its status."
          action={
            <Button variant="outline">
              <Users />
              Invite someone
            </Button>
          }
        />
      </Section>
    </div>
  );
}
