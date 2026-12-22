import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";

/** Whether this request is a visit to the live demo (once per request). */
export const isDemoSession = cache(async (): Promise<boolean> => (await auth())?.demo === true);

/** For the pages the demo does not have (plan, account, connections, first-use guide): back to the app. */
export async function leaveIfDemo(): Promise<void> {
  if (await isDemoSession()) redirect("/");
}
