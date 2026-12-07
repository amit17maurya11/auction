"use client";

import { useState } from "react";
import { ImageIcon, Trash2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Spinner } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

const MAX = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/svg+xml"];

/**
 * Uploads an image straight to a public Supabase bucket and stores the
 * resulting public URL in a hidden form field (`name`).
 */
export function ImageUpload({
  bucket,
  pathPrefix,
  name,
  defaultUrl,
  label = "Image",
  aspect = "aspect-[3/1]",
}: {
  bucket: string;
  pathPrefix: string;
  name: string;
  defaultUrl?: string | null;
  label?: string;
  aspect?: string;
}) {
  const [url, setUrl] = useState(defaultUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!TYPES.includes(file.type)) return setError("Use a JPG, PNG, WebP or SVG image.");
    if (file.size > MAX) return setError("Image must be 5 MB or smaller.");
    setBusy(true);
    const supabase = createClient();
    const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const path = `${pathPrefix}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: upErr } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
    setBusy(false);
    if (upErr) return setError(upErr.message);
    setUrl(supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl);
  }

  return (
    <div>
      <span className="mb-1.5 block text-sm font-medium text-slate-800">{label}</span>
      <input type="hidden" name={name} value={url} />
      <div className={cn("relative w-full max-w-md overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50", aspect)}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={label} className="h-full w-full object-contain" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 p-4 text-center text-xs text-slate-400">
            <ImageIcon className="size-6" aria-hidden />
            No image yet
          </div>
        )}
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/75" aria-live="polite">
            <Spinner className="text-brand-700" />
            <span className="sr-only">Uploading…</span>
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className={buttonClass("outline", "sm", "cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600")}>
          <Upload aria-hidden />
          {url ? "Replace image" : "Upload image"}
          <input type="file" accept={TYPES.join(",")} className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} disabled={busy} />
        </label>
        {url && (
          <button type="button" className={buttonClass("ghost", "sm", "text-slate-500 hover:text-red-600")} onClick={() => setUrl("")}>
            <Trash2 aria-hidden /> Remove
          </button>
        )}
      </div>
      {error && (
        <p className="mt-1.5 text-xs font-medium text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
