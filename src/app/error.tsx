"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-16 text-center sm:py-24" role="alert">
      <span className="flex size-16 items-center justify-center rounded-2xl bg-red-50 text-red-600 ring-1 ring-red-200" aria-hidden>
        <TriangleAlert className="size-8" />
      </span>
      <h1 className="mt-6 font-display text-3xl font-bold tracking-tight text-slate-900">Something went wrong</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-slate-600">
        {error.message?.includes("Missing environment variable") ? error.message : "We couldn't load this page. Please try again."}
      </p>
      {error.digest && <p className="mt-2 font-mono text-xs text-slate-400">Ref: {error.digest}</p>}
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button onClick={reset}>
          <RotateCcw /> Try again
        </Button>
        <Link href="/" className={buttonClass("outline")}>
          Back to home
        </Link>
      </div>
    </div>
  );
}
