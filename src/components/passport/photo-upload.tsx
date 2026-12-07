"use client";

import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Avatar, Spinner } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX = 5 * 1024 * 1024;

/**
 * Uploads a profile photo directly to the public `avatars` bucket under the
 * user's own folder and writes the public URL into a hidden `photo_url` input.
 */
export function PhotoUpload({ userId, name, initialUrl }: { userId: string; name: string; initialUrl: string | null }) {
  const [url, setUrl] = useState(initialUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    setError(null);
    if (!file) return;
    const ext = TYPES[file.type];
    if (!ext) return setError("Use a JPG, PNG or WebP image.");
    if (file.size > MAX) return setError("Image must be 5 MB or smaller.");
    setBusy(true);
    const supabase = createClient();
    const path = `${userId}/photo-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from("avatars").upload(path, file, {
      contentType: file.type,
      cacheControl: "3600",
      upsert: false,
    });
    setBusy(false);
    if (upErr) return setError(upErr.message);
    setUrl(supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);
  }

  return (
    <div className="flex items-center gap-4 sm:gap-5">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className="group relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-4"
        aria-label={url ? "Change photo" : "Upload photo"}
      >
        <Avatar src={url || null} name={name || "Player"} size={92} className="ring-4 ring-slate-100" />
        <span className="absolute -bottom-0.5 -right-0.5 flex size-9 items-center justify-center rounded-full bg-brand-700 text-white shadow-raised ring-4 ring-white transition-colors group-hover:bg-brand-800">
          {busy ? <Spinner className="size-3.5" /> : <Camera className="size-4" aria-hidden />}
        </span>
      </button>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900">Profile photo</p>
        <input type="hidden" name="photo_url" value={url} />
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => onFile(e.target.files?.[0])}
          aria-label="Upload profile photo"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={buttonClass("outline", "sm")} onClick={() => input.current?.click()} disabled={busy}>
            {busy ? <Spinner /> : <Camera className="size-4" />}
            {busy ? "Uploading…" : url ? "Change photo" : "Upload photo"}
          </button>
          {url && !busy && (
            <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setUrl("")}>
              Remove
            </button>
          )}
        </div>
        <p className="mt-1.5 text-xs leading-5 text-slate-500">JPG, PNG or WebP · max 5 MB · a clear face photo helps verification.</p>
        {error && (
          <p role="alert" className="mt-1 text-xs font-medium text-red-600">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
