import { BarChart3, Gavel, IdCard, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";

const POINTS = [
  { icon: IdCard, title: "One Player Passport", body: "A permanent Player ID and profile you reuse in every tournament." },
  { icon: Gavel, title: "Live auctions", body: "Follow bids in real time and see which team picks you." },
  { icon: BarChart3, title: "Verified career stats", body: "Runs, wickets and awards confirmed by organisers." },
];

/** Split layout for sign-in / sign-up: floodlit brand panel + form column. */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-raised lg:grid-cols-[1.05fr_1fr]">
      <aside className="surface-stadium relative hidden overflow-hidden p-10 text-white lg:flex lg:flex-col">
        <div className="pitch-stripes absolute inset-0 opacity-70" aria-hidden />
        <div className="absolute -bottom-24 -right-24 size-80 rounded-full border-[28px] border-white/[0.04]" aria-hidden />
        <div className="relative flex h-full flex-col">
          <Logo dark />
          <h2 className="mt-12 font-display text-5xl font-bold uppercase leading-[0.95] tracking-wide">
            Your cricket,
            <br />
            <span className="text-brand-400">verified.</span>
          </h2>
          <ul className="mt-10 space-y-5">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-3.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                  <p.icon className="size-5 text-brand-300" aria-hidden />
                </span>
                <div>
                  <p className="font-semibold">{p.title}</p>
                  <p className="text-sm leading-relaxed text-slate-300">{p.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-auto flex items-center gap-2 pt-10 text-xs text-slate-400">
            <ShieldCheck className="size-4 text-brand-400" aria-hidden /> Private details are only shared with your tournament organisers.
          </p>
        </div>
      </aside>
      <div className="px-5 py-8 sm:px-10 sm:py-12">
        <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{subtitle}</p>
        <div className="mt-8">{children}</div>
        {footer && <div className="mt-6 text-center text-sm text-slate-600">{footer}</div>}
      </div>
    </div>
  );
}
