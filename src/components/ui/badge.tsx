import { cn } from "./cn";

export type Tone = "slate" | "green" | "amber" | "red" | "blue" | "purple" | "brand" | "gold" | "dark";
const tones: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  green: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-sky-50 text-sky-800 ring-sky-200",
  purple: "bg-violet-50 text-violet-700 ring-violet-200",
  brand: "bg-brand-50 text-brand-800 ring-brand-200",
  gold: "bg-gold-50 text-gold-600 ring-gold-300",
  dark: "bg-white/10 text-white ring-white/20",
};

export function Badge({ tone = "slate", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset [&_svg]:size-3.5",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

export const statusTone: Record<string, Tone> = {
  approved: "green",
  sold: "green",
  completed: "slate",
  live: "red",
  payment_verified: "blue",
  payment_submitted: "amber",
  pending_payment: "amber",
  pending: "amber",
  queued: "slate",
  scheduled: "blue",
  registration: "green",
  auction: "purple",
  ongoing: "blue",
  draft: "slate",
  rejected: "red",
  unsold: "amber",
  withdrawn: "slate",
  paused: "amber",
  abandoned: "slate",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <Badge tone={statusTone[status] ?? "slate"}>
      {status === "live" && (
        <span className="relative flex size-2" aria-hidden>
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75" />
          <span className="relative inline-flex size-2 rounded-full bg-red-500" />
        </span>
      )}
      <span className="capitalize">{label ?? status.replace(/_/g, " ")}</span>
    </Badge>
  );
}
