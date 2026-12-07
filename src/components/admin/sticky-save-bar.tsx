import { cn } from "@/components/ui/cn";

/** Save bar that sticks to the bottom of the viewport while a long form is on screen. */
export function StickySaveBar({ children, note, className }: { children: React.ReactNode; note?: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 -mx-5 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-5 py-3 backdrop-blur supports-[backdrop-filter]:bg-white/80 sm:-mx-6 sm:px-6",
        className,
      )}
    >
      <p className="text-xs text-slate-500">{note}</p>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}
