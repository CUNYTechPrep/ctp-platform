import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export type UserAvatarSize = "sm" | "md" | "lg" | "xl";

const sizeClasses: Record<UserAvatarSize, string> = {
  sm: "size-6 text-xs",
  md: "size-9 text-sm",
  lg: "size-12 text-base",
  xl: "size-20 text-xl",
};

// First letter of the first and last word, uppercased. Falls back to "?".
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  // Array.from splits by code point, so characters outside the BMP (surrogate
  // pairs) are kept whole.
  const first = Array.from(words[0] ?? "")[0] ?? "";
  const last = words.length > 1 ? (Array.from(words[words.length - 1] ?? "")[0] ?? "") : "";
  return (first + last).toUpperCase();
}

export function UserAvatar({
  name,
  image,
  size = "md",
  className,
}: {
  name: string;
  image?: string | null;
  size?: UserAvatarSize;
  className?: string;
}) {
  // The root is the image with the full name as its label. The image and the
  // initials are hidden from assistive tech so the name is announced once.
  return (
    <Avatar role="img" aria-label={name} className={cn(sizeClasses[size], className)}>
      {image ? <AvatarImage src={image} alt="" /> : null}
      <AvatarFallback aria-hidden="true" className="bg-secondary font-medium text-secondary-foreground">
        {initialsFor(name)}
      </AvatarFallback>
    </Avatar>
  );
}
