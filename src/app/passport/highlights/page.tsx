import type { Metadata } from "next";
import { requirePlayer } from "@/lib/auth";
import { signedVideoUrl } from "@/lib/queries";
import type { PlayerVideo } from "@/lib/types";
import { MODERATION_STATUS, VIDEO_VISIBILITY, formatDate } from "@/lib/format";
import { formatBytes } from "@/lib/passport/video";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Clapperboard, Link2, Upload } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { StatusBadge, Badge } from "@/components/ui/badge";
import { Field, Input, Options, Select, Textarea } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { VideoEmbed } from "@/components/player/video-embed";
import { PassportNav } from "@/components/passport/passport-nav";
import { HighlightUploader } from "@/components/passport/highlight-uploader";
import { addVideoLink, deleteVideo, updateVideo } from "./actions";

export const metadata: Metadata = { title: "My highlights" };

export default async function HighlightsPage() {
  const { supabase, player, user } = await requirePlayer();
  const { data } = await supabase
    .from("player_videos")
    .select("*")
    .eq("player_id", player.id)
    .order("created_at", { ascending: false });
  const videos = (data as PlayerVideo[]) ?? [];
  const urls = new Map(
    await Promise.all(
      videos
        .filter((v) => v.source === "upload" && v.storage_path)
        .map(async (v) => [v.id, await signedVideoUrl(supabase, v.storage_path!)] as const),
    ),
  );
  const atLimit = videos.length >= 10;

  return (
    <div>
      <PageHeader
        eyebrow={player.player_code}
        title="Highlight videos"
        description="Show team owners what you can do before the auction. Every highlight is reviewed by an organiser before it becomes visible."
      />
      <PassportNav />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader icon={<Upload />} title="Upload a video" description={`${videos.length}/10 highlights used`} />
            <CardBody>
              <HighlightUploader userId={user.id} disabled={atLimit} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader icon={<Link2 />} title="…or add a YouTube / Vimeo link" description="Paste a link to a highlight you already posted." />
            <CardBody>
              <ActionForm action={addVideoLink} className="space-y-4" resetOnSuccess>
                <Field label="Video link" htmlFor="url">
                  <Input id="url" name="url" type="url" placeholder="https://youtu.be/…" required disabled={atLimit} />
                </Field>
                <Field label="Title" htmlFor="link-title">
                  <Input id="link-title" name="title" required minLength={3} maxLength={100} disabled={atLimit} />
                </Field>
                <Field label="Description (optional)" htmlFor="link-desc">
                  <Textarea id="link-desc" name="description" rows={2} maxLength={500} disabled={atLimit} />
                </Field>
                <Field label="Who can watch" htmlFor="link-vis">
                  <Select id="link-vis" name="visibility" defaultValue="teams" disabled={atLimit}>
                    <Options map={VIDEO_VISIBILITY} />
                  </Select>
                </Field>
                <SubmitButton disabled={atLimit}>Add link</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-3">
          {videos.length === 0 && (
            <EmptyState title="No highlights yet" description="Upload a clip or paste a link to get started." icon={<Clapperboard />} />
          )}
          {videos.map((v) => (
            <Card key={v.id}>
              <CardBody className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold">{v.title}</h3>
                    <p className="text-xs text-slate-500">
                      Added {formatDate(v.created_at)} · {v.source === "upload" ? `Upload · ${formatBytes(v.size_bytes)}` : v.source === "youtube" ? "YouTube" : "Vimeo"}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <StatusBadge status={v.status} label={MODERATION_STATUS[v.status]} />
                    <Badge>{v.visibility === "public" ? "Public" : v.visibility === "teams" ? "Teams only" : "Private"}</Badge>
                  </div>
                </div>
                {v.status === "rejected" && v.rejection_reason && (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Rejected: {v.rejection_reason}</p>
                )}
                <VideoEmbed video={v} signedUrl={urls.get(v.id)} />
                {v.description && <p className="text-sm text-slate-600">{v.description}</p>}
                <details className="rounded-lg border border-slate-200 p-3">
                  <summary className="cursor-pointer text-sm font-medium">Edit details & privacy</summary>
                  <ActionForm action={updateVideo} className="mt-3 space-y-3">
                    <input type="hidden" name="id" value={v.id} />
                    <Field label="Title" htmlFor={`t-${v.id}`}>
                      <Input id={`t-${v.id}`} name="title" defaultValue={v.title} required minLength={3} maxLength={100} />
                    </Field>
                    <Field label="Description" htmlFor={`d-${v.id}`}>
                      <Textarea id={`d-${v.id}`} name="description" defaultValue={v.description ?? ""} rows={2} maxLength={500} />
                    </Field>
                    <Field label="Who can watch" htmlFor={`v-${v.id}`} hint="Changing only privacy keeps the approval; editing text re-submits for moderation.">
                      <Select id={`v-${v.id}`} name="visibility" defaultValue={v.visibility}>
                        <Options map={VIDEO_VISIBILITY} />
                      </Select>
                    </Field>
                    <SubmitButton size="sm">Save</SubmitButton>
                  </ActionForm>
                </details>
                <ActionForm action={deleteVideo} confirm="Delete this highlight permanently?">
                  <input type="hidden" name="id" value={v.id} />
                  <SubmitButton variant="ghost" size="sm" className="text-red-600 hover:bg-red-50">
                    Delete highlight
                  </SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
