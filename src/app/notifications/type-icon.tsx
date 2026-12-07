import {
  Award,
  Bell,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  Clapperboard,
  CreditCard,
  FileBadge,
  Gavel,
  Radio,
  Trophy,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/components/ui/cn";

const MAP: Record<string, { icon: LucideIcon; cls: string }> = {
  registration_confirmation: { icon: ClipboardCheck, cls: "bg-sky-50 text-sky-700" },
  payment_verification: { icon: CreditCard, cls: "bg-emerald-50 text-emerald-700" },
  registration_review: { icon: ClipboardCheck, cls: "bg-brand-50 text-brand-700" },
  new_registration: { icon: UserPlus, cls: "bg-brand-50 text-brand-700" },
  auction_schedule: { icon: CalendarClock, cls: "bg-violet-50 text-violet-700" },
  auction_status: { icon: Radio, cls: "bg-red-50 text-red-600" },
  auction_result: { icon: Gavel, cls: "bg-gold-50 text-gold-600" },
  team_assignment: { icon: Users, cls: "bg-sky-50 text-sky-700" },
  match_schedule: { icon: CalendarDays, cls: "bg-slate-100 text-slate-700" },
  match_result: { icon: Trophy, cls: "bg-gold-50 text-gold-600" },
  achievement: { icon: Award, cls: "bg-gold-50 text-gold-600" },
  video_moderation: { icon: Clapperboard, cls: "bg-violet-50 text-violet-700" },
  certificate: { icon: FileBadge, cls: "bg-emerald-50 text-emerald-700" },
};

/** Coloured icon tile for a notification type. */
export function NotificationTypeIcon({ type, className }: { type: string; className?: string }) {
  const m = MAP[type] ?? { icon: Bell, cls: "bg-slate-100 text-slate-600" };
  const Icon = m.icon;
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", m.cls, className)} aria-hidden>
      <Icon className="size-[18px]" />
    </span>
  );
}
