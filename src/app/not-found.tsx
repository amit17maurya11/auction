import { Compass } from "lucide-react";
import { LinkButton } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-16 text-center sm:py-24">
      <span className="flex size-16 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-raised" aria-hidden>
        <Compass className="size-8" />
      </span>
      <p className="mt-6 font-display text-7xl font-bold leading-none text-slate-200">404</p>
      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">Out for a duck — page not found</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-slate-600">The page doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <LinkButton href="/">Back to home</LinkButton>
        <LinkButton href="/tournaments" variant="outline">
          Browse tournaments
        </LinkButton>
      </div>
    </div>
  );
}
