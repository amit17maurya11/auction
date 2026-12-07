import type { PlayerVideo } from "@/lib/types";

/**
 * Renders a highlight: YouTube / Vimeo privacy-friendly embeds, or a native
 * <video> for uploads (pass a short-lived signed URL from signedVideoUrl()).
 */
export function VideoEmbed({ video, signedUrl }: { video: Pick<PlayerVideo, "source" | "external_id" | "title" | "mime_type">; signedUrl?: string | null }) {
  const frame = "aspect-video w-full overflow-hidden rounded-lg bg-black";
  if (video.source === "youtube" && video.external_id) {
    return (
      <iframe
        className={frame}
        src={`https://www.youtube-nocookie.com/embed/${video.external_id}`}
        title={video.title}
        loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );
  }
  if (video.source === "vimeo" && video.external_id) {
    return (
      <iframe
        className={frame}
        src={`https://player.vimeo.com/video/${video.external_id}?dnt=1`}
        title={video.title}
        loading="lazy"
        allow="fullscreen; picture-in-picture"
        allowFullScreen
      />
    );
  }
  if (video.source === "upload" && signedUrl) {
    return (
      <video className={frame} controls preload="metadata" controlsList="nodownload">
        <source src={signedUrl} type={video.mime_type ?? "video/mp4"} />
        Your browser does not support video playback.
      </video>
    );
  }
  return <div className={`${frame} flex items-center justify-center text-sm text-slate-400`}>Video unavailable</div>;
}
