import type { NextConfig } from "next";

/** On every response. The Content-Security-Policy (with a nonce per request) is set by the proxy, on pages. */
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // A second local instance (the demo on another port) builds into its own folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The first-use guide used to live at /comecar.
  async redirects() {
    return [{ source: "/comecar", destination: "/onboarding", permanent: true }];
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // Statement import sends the file (up to 5 MB) to a server action; the default body limit is 1 MB.
  experimental: { optimizePackageImports: ["@/components/icons"], serverActions: { bodySizeLimit: "6mb" } },
  allowedDevOrigins: ["127.0.0.1"],
  serverExternalPackages: ["@libsql/client", "libsql"],
  // `libsql` loads its native binary with a computed require that tracing cannot follow; Vercel runs Linux x64 (glibc).
  // The local database never goes into a build.
  outputFileTracingExcludes: { "/**": ["./data/**/*"] },
  outputFileTracingIncludes: { "/**": ["./node_modules/@libsql/linux-x64-gnu/**/*"] },
};

export default nextConfig;
