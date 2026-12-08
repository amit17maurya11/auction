import { Skeleton } from "@/components/ui/misc";

export default function Loading() {
  return (
    <div className="space-y-10" aria-busy="true" aria-label="Loading passport">
      <div className="surface-stadium rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col items-center gap-6 md:flex-row">
          <div className="size-32 animate-pulse rounded-full bg-white/10" />
          <div className="w-full flex-1 space-y-3">
            <div className="h-6 w-40 animate-pulse rounded-full bg-white/10" />
            <div className="h-12 w-72 max-w-full animate-pulse rounded-lg bg-white/10" />
            <div className="h-4 w-48 animate-pulse rounded bg-white/10" />
            <div className="grid grid-cols-2 gap-4 pt-2 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 animate-pulse rounded bg-white/10" />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Skeleton className="h-48 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
        </div>
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  );
}
