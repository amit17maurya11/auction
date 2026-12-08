import Link from "next/link";
import type { Metadata } from "next";
import { getMyPlayer, requireUser } from "@/lib/auth";
import { signedVideoUrl } from "@/lib/queries";
import type { Player, PlayerVideo } from "@/lib/types";
import { formatDateTime, VIDEO_VISIBILITY } from "@/lib/format";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, PageHeader, Pagination, parsePage } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { VideoEmbed } from "@/components/player/video-embed";
import { moderate } from "./actions";

export const metadata: Metadata = { title: "Video moderation" };
const PAGE_SIZE = 10;

export default async function ModerationPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = parsePage((await searchParams).page);
  const { supabase } = await requireUser("/admin/moderation");
  const me = await getMyPlayer();
  let q = supabase
    .from("player_videos")
    .select("*, players(full_name, player_code)", { count: "exact" })
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (me) q = q.neq("player_id", me.id);
  const { data, count } = await q;
  const videos = (data as unknown as (PlayerVideo & { players: Pick<Player, "full_name" | "player_code"> })[]) ?? [];
  const urls = await Promise.all(videos.map((v) => (v.source === "upload" && v.storage_path ? signedVideoUrl(supabase, v.storage_path, 1800) : null)));

  return (
    <div>
      <PageHeader
        eyebrow={
          <Link href="/admin" className="hover:underline">
            ← Admin
          </Link>
        }
        title="Highlight moderation"
        description="Review player highlight videos before they become visible. You see videos from players registered in tournaments you administer."
      />
      {videos.length === 0 ? (
        <EmptyState title="Nothing to review" description="New highlight submissions will appear here." />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {videos.map((v, i) => (
            <Card key={v.id}>
              <CardBody className="space-y-3">
                <VideoEmbed video={v} signedUrl={urls[i]} />
                <div>
                  <p className="font-semibold">{v.title}</p>
                  <p className="text-xs text-slate-500">
                    by{" "}
                    <Link href={`/players/${v.players.player_code}`} className="font-medium hover:underline" target="_blank">
                      {v.players.full_name}
                    </Link>{" "}
                    · {formatDateTime(v.created_at)} · {v.source}
                    {v.size_bytes ? ` · ${(v.size_bytes / 1024 / 1024).toFixed(1)} MB` : ""}
                  </p>
                  {v.description && <p className="mt-1 text-sm text-slate-600">{v.description}</p>}
                  <Badge className="mt-2">{VIDEO_VISIBILITY[v.visibility]}</Badge>
                </div>
                <div className="flex flex-wrap items-start gap-3 border-t border-slate-100 pt-3">
                  <ActionForm action={moderate}>
                    <input type="hidden" name="video_id" value={v.id} />
                    <input type="hidden" name="decision" value="approved" />
                    <SubmitButton size="sm">Approve</SubmitButton>
                  </ActionForm>
                  <ActionForm action={moderate} className="flex flex-1 gap-2">
                    <input type="hidden" name="video_id" value={v.id} />
                    <input type="hidden" name="decision" value="rejected" />
                    <Input name="reason" placeholder="Reason for rejection" required minLength={3} maxLength={300} className="h-8" />
                    <SubmitButton size="sm" variant="danger">
                      Reject
                    </SubmitButton>
                  </ActionForm>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} basePath="/admin/moderation" />
    </div>
  );
}
