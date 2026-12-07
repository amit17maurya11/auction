import { BadgeCheck, Hand, Swords, Target, Zap } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/badge";
import { PLAYING_ROLES } from "@/lib/format";
import type { PlayingRole } from "@/lib/types";

const tone: Record<PlayingRole, Tone> = { batsman: "blue", bowler: "red", all_rounder: "purple", wicket_keeper: "amber" };
const Icon: Record<PlayingRole, typeof Swords> = { batsman: Swords, bowler: Target, all_rounder: Zap, wicket_keeper: Hand };

export function RoleBadge({ role }: { role: PlayingRole }) {
  const I = Icon[role];
  return (
    <Badge tone={tone[role]}>
      <I aria-hidden /> {PLAYING_ROLES[role]}
    </Badge>
  );
}

export function VerifiedBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <Badge tone="green" title="Identity verified by tournament organisers">
      <BadgeCheck aria-hidden /> Verified
    </Badge>
  ) : (
    <Badge tone="slate">Unverified</Badge>
  );
}
