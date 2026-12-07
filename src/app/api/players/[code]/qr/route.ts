import { createClient } from "@/lib/supabase/server";
import { PLAYER_CODE_RE, profileUrl, qrPng } from "@/lib/passport/qr";

export const runtime = "nodejs";

/** Downloadable PNG QR code that opens the player's public profile. */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = decodeURIComponent((await params).code).toUpperCase();
  if (!PLAYER_CODE_RE.test(code)) return new Response("Invalid player id", { status: 400 });
  const supabase = await createClient();
  const { data } = await supabase.from("players").select("id").eq("player_code", code).maybeSingle();
  if (!data) return new Response("Player not found", { status: 404 });
  const png = await qrPng(profileUrl(code), 800);
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="${code}-qr.png"`,
      "Cache-Control": "public, max-age=86400",
    },
  });
}
