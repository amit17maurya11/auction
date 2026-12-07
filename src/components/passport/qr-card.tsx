import { Download, Link2 } from "lucide-react";
import { profileUrl, qrSvg } from "@/lib/passport/qr";
import { buttonClass } from "@/components/ui/button";
import { ShareButtons } from "./share-buttons";

/** Player QR code + download + share controls. */
export async function QrShareCard({ playerCode, playerName }: { playerCode: string; playerName: string }) {
  const url = profileUrl(playerCode);
  const svg = await qrSvg(url);
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
      <div className="mx-auto flex shrink-0 flex-col items-center gap-2 sm:mx-0">
        <div
          className="size-40 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-card [&>svg]:h-full [&>svg]:w-full"
          role="img"
          aria-label={`QR code linking to ${playerName}'s profile`}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <span className="font-mono text-[11px] tracking-wider text-slate-500">{playerCode}</span>
      </div>
      <div className="min-w-0 flex-1 space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Public profile link</p>
          <a href={url} className="mt-1 flex items-start gap-1.5 break-all text-sm font-medium text-brand-700 hover:underline">
            <Link2 className="mt-0.5 size-4 shrink-0" aria-hidden />
            {url}
          </a>
        </div>
        <ShareButtons
          url={url}
          title={`${playerName} · ${playerCode}`}
          text={`Check out ${playerName}'s verified cricket Player Passport (${playerCode})`}
        />
        <a href={`/api/players/${encodeURIComponent(playerCode)}/qr`} className={buttonClass("ghost", "sm", "-ml-3")} download>
          <Download aria-hidden /> Download QR code (PNG)
        </a>
      </div>
    </div>
  );
}
