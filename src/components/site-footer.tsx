import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export function SiteFooter() {
  return (
    <footer className="no-print mt-12 border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between lg:px-8">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-3 text-sm leading-relaxed text-slate-500">
            Verified player identities, tournament registration and live auctions for local cricket leagues.
          </p>
        </div>
        <nav className="grid grid-cols-2 gap-x-12 gap-y-2 text-sm sm:grid-cols-3" aria-label="Footer">
          <Link href="/tournaments" className="text-slate-600 hover:text-slate-900">Tournaments</Link>
          <Link href="/players" className="text-slate-600 hover:text-slate-900">Players</Link>
          <Link href="/verify" className="text-slate-600 hover:text-slate-900">Verify a certificate</Link>
          <Link href="/passport" className="text-slate-600 hover:text-slate-900">My Passport</Link>
          <Link href="/dashboard" className="text-slate-600 hover:text-slate-900">Dashboard</Link>
          <Link href="/settings" className="text-slate-600 hover:text-slate-900">Account</Link>
        </nav>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-slate-100 py-4 text-xs text-slate-400">
        <span>© {new Date().getFullYear()} CricAuction</span>
        <Link href="/privacy" className="hover:text-slate-700">Privacy Policy</Link>
        <Link href="/terms" className="hover:text-slate-700">Terms of Service</Link>
      </div>
    </footer>
  );
}
