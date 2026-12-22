import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LandingPage } from "@/features/landing/LandingPage";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Preços" };

/**
 * The prices live on the landing page. A visitor goes there (not a permanent
 * redirect: the browser would remember it after signing in, when the answer is another); someone signed in, whose "/" is the app, sees the same
 * page here, so "Hospedar por conta própria" in the subscription screens still has where to go.
 */
export default async function PricingPage() {
  const signedIn = await requireUser().then(
    () => true,
    () => false,
  );
  if (!signedIn) redirect("/#precos");
  return <LandingPage nonce={(await headers()).get("x-nonce") ?? undefined} />;
}
