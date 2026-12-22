import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { cx } from "@/lib/cx";

/**
 * A single centered card for the screens outside the app shell ("Criar conta"): the logo on its navy band on top, the content
 * below. Same composition as the sign-in of the auth theme. Follows the light and dark themes.
 */
export function CenteredCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-page px-4 py-10 text-ink">
      <div className={cx("w-full max-w-[460px] overflow-hidden rounded-3xl border border-line bg-surface", className)}>
        <div className="flex justify-center bg-nav px-6 py-6 text-nav-text">
          <Logo height={64} />
        </div>
        <div className="p-7 sm:p-9">{children}</div>
      </div>
    </main>
  );
}
