import type { NextConfig } from "next";
import { createMDX } from "fumadocs-mdx/next";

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
  // The live demo is this same code built for "/demo" (src/config/app-base.ts); empty for the product.
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  // The Docker image runs the standalone server (web/Dockerfile sets NEXT_OUTPUT); everything else builds as before.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // The dev terminal prints the arguments of every server function call: a card typed in the payment form would show there.
  logging: { serverFunctions: false },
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
  // Old local files (web/data, from when the app kept its own database) never go into a build.
  outputFileTracingExcludes: { "/**": ["./data/**/*"] },
};

// The public documentation (/docs) is MDX in content/docs, read by Fumadocs.
export default createMDX()(nextConfig);
