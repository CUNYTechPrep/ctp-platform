"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";

import { UserAvatar } from "@/components/ctp/user-avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { shrinkPicture } from "@/lib/avatars/shrink";
import { AVATAR_MAX_BYTES } from "@/lib/avatars/validate";

const ACCEPT = "image/png,image/jpeg,image/webp";
const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"];

// Avatar upload with preview. These checks are for quick feedback only: the
// server checks the file's bytes (POST /api/me/avatar) and is authoritative.
export function AvatarUploader({ name, currentUrl }: { name: string; currentUrl: string | null }) {
  const router = useRouter();
  const inputId = useId();
  const errorId = useId();
  const [picked, setPicked] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [shownUrl, setShownUrl] = useState<string | null>(currentUrl);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"shrink" | "upload" | "remove" | null>(null);

  useEffect(() => {
    if (!picked) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(picked);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [picked]);

  async function choose(file: File | undefined) {
    setError(null);
    if (!file) {
      setPicked(null);
      return;
    }
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setPicked(null);
      setError("Choose a PNG, JPEG or WebP image.");
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setPicked(null);
      setBusy("shrink");
      const smaller = await shrinkPicture(file);
      setBusy(null);
      if (smaller) setPicked(smaller);
      else setError("This picture is over 2 MB, and we couldn't make it smaller here. Take a screenshot of it and choose that, or choose another picture.");
      return;
    }
    setPicked(file);
  }

  async function upload() {
    if (!picked) return;
    setBusy("upload");
    setError(null);
    const form = new FormData();
    form.append("file", picked);
    try {
      const response = await fetch("/api/me/avatar", { method: "POST", body: form, headers: { Accept: "application/json" } });
      const body = (await response.json().catch(() => null)) as { avatarUrl?: string; message?: string } | null;
      if (!response.ok || !body?.avatarUrl) {
        setError(body?.message ?? "The picture could not be uploaded. Try again.");
        return;
      }
      setShownUrl(`${body.avatarUrl}?v=${Date.now()}`);
      setPicked(null);
      toast.success("Profile picture updated");
      router.refresh();
    } catch {
      setError("The picture could not be uploaded. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("remove");
    setError(null);
    try {
      const response = await fetch("/api/me/avatar", { method: "DELETE", headers: { Accept: "application/json" } });
      if (!response.ok) {
        setError("The picture could not be removed. Try again.");
        return;
      }
      setShownUrl(null);
      setPicked(null);
      toast.success("Profile picture removed");
      router.refresh();
    } catch {
      setError("The picture could not be removed. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <UserAvatar name={name} image={preview ?? shownUrl} size="xl" />
        <div className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
          <span role="status">{busy === "shrink" ? "Making it smaller..." : preview ? "Preview. Upload to save it." : "PNG, JPEG or WebP. We make a large one smaller."}</span>
          {picked ? <span className="truncate">{picked.name}</span> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor={inputId}
          aria-disabled={busy !== null}
          className={`inline-flex h-10 items-center rounded-full border border-input bg-background px-4 text-sm font-medium shadow-xs focus-within:ring-[3px] focus-within:ring-ring/50 ${busy !== null ? "pointer-events-none opacity-50" : "cursor-pointer hover:bg-accent hover:text-accent-foreground"}`}
        >
          Choose image
        </label>
        {/* Disabled while an upload or removal runs: a pick made then would be dropped silently. */}
        <input
          id={inputId}
          type="file"
          accept={ACCEPT}
          disabled={busy !== null}
          className="sr-only"
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            void choose(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <Button type="button" onClick={() => void upload()} disabled={!picked || busy !== null}>
          {busy === "upload" ? "Uploading..." : "Upload"}
        </Button>
        {picked ? (
          <Button type="button" variant="ghost" onClick={() => setPicked(null)} disabled={busy !== null}>
            Cancel
          </Button>
        ) : null}
        {shownUrl ? (
          <Button type="button" variant="outline" onClick={() => void remove()} disabled={busy !== null}>
            {busy === "remove" ? "Removing..." : "Remove picture"}
          </Button>
        ) : null}
      </div>
      {error ? (
        <Alert variant="destructive" id={errorId} role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
