import { handlers } from "@/auth";

// Auth.js endpoints (/api/auth/signin/google, /api/auth/callback/google, /api/auth/session, ...).
// More specific than the /api optional catch-all, so it wins for every /api/auth/* path.
export const runtime = "nodejs";
export const { GET, POST } = handlers;
