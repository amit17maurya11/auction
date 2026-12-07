"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Field, Input, Options, Select, Textarea } from "@/components/ui/form";
import { Spinner } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { VIDEO_VISIBILITY } from "@/lib/format";
import { VIDEO_EXTENSIONS, VIDEO_MAX_BYTES, VIDEO_MIME_TYPES, formatBytes } from "@/lib/passport/video";
import { finalizeVideoUpload } from "@/app/passport/highlights/actions";

type Mime = (typeof VIDEO_MIME_TYPES)[number];

/** Validates + uploads a highlight file to private storage, then registers it server-side. */
export function HighlightUploader({ userId, disabled }: { userId: string; disabled?: boolean }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [stage, setStage] = useState<"idle" | "uploading" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function pick(f: File | undefined) {
    setError(null);
    setDone(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setFile(null);
    if (!f) return;
    if (!VIDEO_MIME_TYPES.includes(f.type as Mime)) return setError("Only MP4, WebM or MOV videos are supported.");
    if (f.size > VIDEO_MAX_BYTES) return setError(`Video is ${formatBytes(f.size)} — the limit is 100 MB.`);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) return setError("Choose a video file first.");
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get("title") ?? "").trim();
    if (title.length < 3) return setError("Give your highlight a title (3+ characters).");
    setError(null);
    setStage("uploading");
    const supabase = createClient();
    const path = `${userId}/${crypto.randomUUID()}.${VIDEO_EXTENSIONS[file.type as Mime]}`;
    const { error: upErr } = await supabase.storage.from("highlights").upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (upErr) {
      setStage("idle");
      return setError(upErr.message);
    }
    setStage("saving");
    const res = await finalizeVideoUpload({
      path,
      title,
      description: String(fd.get("description") ?? ""),
      visibility: String(fd.get("visibility") ?? "teams"),
    });
    setStage("idle");
    if (!res.ok) return setError(res.error);
    formRef.current?.reset();
    pick(undefined);
    setDone(res.message ?? "Uploaded.");
    router.refresh();
  }

  const busy = stage !== "idle";
  return (
    <form ref={formRef} onSubmit={submit} className="space-y-4">
      <Field label="Video file" htmlFor="video-file" hint="MP4, WebM or MOV · max 100 MB">
        <input
          id="video-file"
          type="file"
          accept={VIDEO_MIME_TYPES.join(",")}
          disabled={busy || disabled}
          onChange={(e) => pick(e.target.files?.[0])}
          className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-slate-800"
        />
      </Field>
      {preview && file && (
        <div>
          <video src={preview} controls preload="metadata" className="aspect-video w-full rounded-lg bg-black" />
          <p className="mt-1 text-xs text-slate-500">
            {file.name} · {formatBytes(file.size)}
          </p>
        </div>
      )}
      <Field label="Title" htmlFor="up-title">
        <Input id="up-title" name="title" required minLength={3} maxLength={100} disabled={busy || disabled} />
      </Field>
      <Field label="Description (optional)" htmlFor="up-desc">
        <Textarea id="up-desc" name="description" maxLength={500} rows={2} disabled={busy || disabled} />
      </Field>
      <Field label="Who can watch" htmlFor="up-vis">
        <Select id="up-vis" name="visibility" defaultValue="teams" disabled={busy || disabled}>
          <Options map={VIDEO_VISIBILITY} />
        </Select>
      </Field>
      <button type="submit" className={buttonClass("primary")} disabled={busy || disabled || !file}>
        {busy ? <Spinner /> : <Upload className="size-4" />}
        {stage === "uploading" ? "Uploading video…" : stage === "saving" ? "Verifying upload…" : "Upload highlight"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-emerald-700">
          {done}
        </p>
      )}
    </form>
  );
}
