import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The live demo is the same code built with NEXT_PUBLIC_BASE_PATH=/demo. What keeps it apart from the product on the same address.

const cookieRead = vi.hoisted(() => vi.fn());
vi.mock("next-auth/jwt", () => ({ getToken: cookieRead }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: "authjs.session-token=somebody-elses" }) }));
vi.mock("@/auth", () => ({ auth: () => { throw new Error("the demo must not read the session"); }, signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@/server/demo", async (original) => ({ ...(await original<typeof import("@/server/demo")>()), demoToken: async () => ({ accessToken: "demo-token", expiresAt: 1 }) }));

const visit = async (path: string) => (await import("@/proxy")).default(new NextRequest(`http://localhost:3000${path}`), {} as never) as Promise<Response>;

describe("the demo app", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/demo");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://plannu.example");
  });

  it("is always the example person, and never reads the session of the address", async () => {
    const { currentAccount } = await import("@/server/session");
    const { currentTokens } = await import("@/server/session-token");
    expect(await currentAccount()).toMatchObject({ userId: "plannu-demo-visitor", name: "Marina Teixeira", termsAccepted: true });
    expect(await currentTokens()).toMatchObject({ accessToken: "demo-token" });
    expect(cookieRead).not.toHaveBeenCalled();
  });

  it("opens its screens with no login, with the security policy and no cookie", async () => {
    for (const path of ["/", "/lancamentos", "/contas", "/api/market/list"]) {
      const response = await visit(path);
      expect(response.headers.get("location"), path).toBeNull();
      expect(response.headers.get("set-cookie"), path).toBeNull();
      expect(response.status, path).toBe(200);
    }
    expect((await visit("/")).headers.get("content-security-policy")).toContain("nonce-");
  });

  it("opens the login and the public pages in the product", async () => {
    for (const path of ["/login", "/criar-conta", "/termos", "/privacidade", "/docs/importar-extratos"]) {
      expect((await visit(path)).headers.get("location"), path).toBe(`https://plannu.example${path}`);
    }
  });

  it("goes back to its first screen from what needs an account", async () => {
    for (const path of ["/conta", "/conta/exclusao", "/assinatura", "/open-finance", "/onboarding", "/admin"]) {
      expect((await visit(path)).headers.get("location"), path).toBe("https://plannu.example/demo");
    }
    for (const path of ["/api/export", "/api/conta/exportar", "/api/admin/server", "/api/auth/session"]) expect((await visit(path)).status, path).toBe(404);
  });

  it("keeps its preferences apart from the ones of the product", async () => {
    const setItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { setItem, getItem: () => null } });
    (await import("@/lib/storage")).writeStorage("yf-hide-values", "true");
    expect(setItem).toHaveBeenCalledWith("demo:yf-hide-values", "true");
    vi.unstubAllGlobals();
  });
});

describe("addresses written by hand", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]));

  it("go through withBase, or the demo would call the product, where somebody may be signed in", () => {
    const src = resolve(process.cwd(), "src");
    const wrong = files(src)
      .filter((file) => /\.tsx?$/.test(file) && !file.startsWith(join(src, "server")) && !file.startsWith(join(src, "app", "api")))
      .flatMap((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          .filter((line) => /fetch\(\s*["'`]\/|(?:href|src|action|file)=["']\/(?:api|brand|institutions)\/|["'`]\/(?:brand|institutions)\//.test(line) && !line.includes("withBase("))
          .map((line) => `${file.slice(src.length)}: ${line.trim()}`),
      )
      // Read by other sites through metadataBase, only on the landing page, which the demo does not have.
      .filter((line) => !/[\\/]landing[\\/]metadata\.ts/.test(line));
    expect(wrong).toEqual([]);
  });
});
