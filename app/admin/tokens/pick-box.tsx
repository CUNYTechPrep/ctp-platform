import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** A list to pick one thing from. `none` is what picking nothing means. */
export function PickBox({ id, label, about, value, onChange, options, none, busy }: { id: string; label: string; about?: string; value: string | null; onChange: (value: string | null) => void; options: { value: string; text: string }[]; none?: string; busy: boolean }) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value ?? "none"} onValueChange={(next) => onChange(next === "none" ? null : next)} disabled={busy}>
        <SelectTrigger id={id} className="w-full" aria-describedby={about ? `${id}-about` : undefined}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {none && <SelectItem value="none">{none}</SelectItem>}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>{option.text}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {about && <p id={`${id}-about`} className="text-sm text-muted-foreground">{about}</p>}
    </div>
  );
}
