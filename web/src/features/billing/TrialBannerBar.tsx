"use client";

import Link from "next/link";
import { useState } from "react";
import { XIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { SELF_HOST_HREF } from "@/config/public-links";
import { BANNER_COOKIE, type BannerKind } from "./labels";

/** The visible bar of <TrialBanner/>: the message, "Assinar" and a close button. */
export function TrialBannerBar({ kind, text, dismissKey }: { kind: BannerKind; text: string; dismissKey: string }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;

  const dismiss = () => {
    document.cookie = `${BANNER_COOKIE}=${dismissKey}; path=/; max-age=${60 * 60 * 24}; samesite=lax`;
    setHidden(true);
  };

  return (
    <div
      role="status"
      className={cx(
        "flex min-h-10 items-center gap-3 px-4 py-1.5 text-[13.5px] sm:px-6",
        kind === "read_only" ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent-text",
      )}
    >
      <p className="min-w-0 flex-1">
        <span className="font-medium">{text}</span>
        <span aria-hidden="true"> · </span>
        <Link href="/assinatura" className="font-semibold underline underline-offset-2 hover:no-underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          Assinar
        </Link>
        <span aria-hidden="true"> · </span>
        <Link href={SELF_HOST_HREF} className="font-semibold underline underline-offset-2 hover:no-underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          Hospedar por conta própria
        </Link>
      </p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Fechar aviso"
        className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded-lg opacity-80 hover:bg-black/5 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-focus max-sm:size-10 dark:hover:bg-white/10"
      >
        <XIcon aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
