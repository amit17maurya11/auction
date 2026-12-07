import Image from "next/image";
import type { Team } from "@/lib/types";
import { cn } from "@/components/ui/cn";

const sizes = { sm: "size-9 text-xs rounded-lg", md: "size-12 text-sm rounded-xl", lg: "size-16 text-lg rounded-2xl" };
const px = { sm: 36, md: 48, lg: 64 };

/** Team logo, or a crest tile with the short name in the team colour. */
export function TeamCrest({ team, size = "md", className }: { team: Pick<Team, "name" | "short_name" | "logo_url" | "primary_color">; size?: keyof typeof sizes; className?: string }) {
  if (team.logo_url) {
    return (
      <Image
        src={team.logo_url}
        alt={`${team.name} logo`}
        width={px[size]}
        height={px[size]}
        unoptimized
        className={cn("shrink-0 bg-white object-contain p-1 ring-2 ring-white/20", sizes[size], className)}
      />
    );
  }
  return (
    <span
      className={cn("flex shrink-0 items-center justify-center font-display font-bold tracking-wide text-white shadow-sm ring-2 ring-white/20", sizes[size], className)}
      style={{ background: `linear-gradient(135deg, ${team.primary_color || "#16a34a"}, #0b1220 140%)` }}
      aria-hidden
    >
      {(team.short_name || team.name).slice(0, 3).toUpperCase()}
    </span>
  );
}
