"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { buttonClass } from "@/components/ui/button";

/** Share a URL to WhatsApp, X, Facebook, LinkedIn, native share sheet or clipboard. */
export function ShareButtons({ url, title, text }: { url: string; title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);

  const enc = encodeURIComponent;
  const links = [
    { label: "WhatsApp", href: `https://wa.me/?text=${enc(`${text} ${url}`)}`, cls: "bg-[#25D366] text-white hover:bg-[#1ebe5b]" },
    { label: "X", href: `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`, cls: "bg-black text-white hover:bg-slate-800" },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`, cls: "bg-[#1877F2] text-white hover:bg-[#0f63d1]" },
    { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`, cls: "bg-[#0A66C2] text-white hover:bg-[#0954a0]" },
  ];

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {links.map((l) => (
        <a
          key={l.label}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex h-9 items-center rounded-lg px-3.5 text-sm font-semibold shadow-sm transition-colors ${l.cls}`}
        >
          {l.label}
        </a>
      ))}
      <button type="button" onClick={copy} className={buttonClass("outline", "sm")}>
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? "Copied" : "Copy link"}
      </button>
      {canShare && (
        <button
          type="button"
          onClick={() => navigator.share({ title, text, url }).catch(() => undefined)}
          className={buttonClass("outline", "sm")}
        >
          <Share2 className="size-4" /> Share…
        </button>
      )}
    </div>
  );
}
