import { cn } from "@/components/ui/cn";

/** Brand mark: a cricket ball with its seam, on a rounded tile. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("size-9", className)} aria-hidden>
      <defs>
        <linearGradient id="lm-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#16a34a" />
          <stop offset="1" stopColor="#14532d" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#lm-bg)" />
      <circle cx="20" cy="20" r="10.5" fill="#fff" />
      <path d="M13.2 12.6c3.6 2.2 5.6 4.7 6.8 7.4s1.6 5.4 1.1 8.4" fill="none" stroke="#dc2626" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M15.6 11.1c3.6 2.4 5.6 5 6.8 7.7s1.5 5.3 1 8.1" fill="none" stroke="#dc2626" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1.2 2" />
    </svg>
  );
}

export function Logo({ className, dark = false, compact = false }: { className?: string; dark?: boolean; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark className={compact ? "size-8 sm:size-9" : undefined} />
      <span
        className={cn(
          "font-display font-bold uppercase leading-none tracking-wide",
          compact ? "text-[19px] sm:text-[22px]" : "text-[22px]",
          dark ? "text-white" : "text-slate-900",
        )}
      >
        Cric<span className={dark ? "text-brand-400" : "text-brand-700"}>Auction</span>
      </span>
    </span>
  );
}
