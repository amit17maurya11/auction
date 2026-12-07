/** Accepted upload formats for highlight videos (mirrors the storage bucket + DB checks). */
export const VIDEO_MIME_TYPES = ["video/mp4", "video/webm", "video/quicktime"] as const;
export const VIDEO_MAX_BYTES = 100 * 1024 * 1024;
export const VIDEO_EXTENSIONS: Record<(typeof VIDEO_MIME_TYPES)[number], string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export type ParsedVideoLink = { source: "youtube" | "vimeo"; externalId: string };

/** Extracts a YouTube or Vimeo id from a share/watch/embed URL. Returns null if unsupported. */
export function parseVideoLink(input: string): ParsedVideoLink | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.replace(/^www\.|^m\./, "");
  const ytId = /^[A-Za-z0-9_-]{11}$/;

  if (host === "youtu.be") {
    const id = url.pathname.split("/")[1] ?? "";
    return ytId.test(id) ? { source: "youtube", externalId: id } : null;
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    const v = url.searchParams.get("v");
    if (v && ytId.test(v)) return { source: "youtube", externalId: v };
    const parts = url.pathname.split("/").filter(Boolean);
    if (["shorts", "embed", "live", "v"].includes(parts[0] ?? "") && parts[1] && ytId.test(parts[1])) {
      return { source: "youtube", externalId: parts[1] };
    }
    return null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = url.pathname
      .split("/")
      .filter(Boolean)
      .find((p) => /^\d{5,12}$/.test(p));
    return id ? { source: "vimeo", externalId: id } : null;
  }
  return null;
}

export function formatBytes(bytes: number | null | undefined) {
  if (!bytes) return "—";
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.ceil(bytes / 1024)} KB`;
}
