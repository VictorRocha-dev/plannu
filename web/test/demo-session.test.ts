import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: null as null | { demo?: boolean; error?: string }, signOut: vi.fn(), redirect: vi.fn((to: string) => { throw new Error(`redirect:${to}`); }) }));
vi.mock("@/auth", () => ({ auth: async () => mocks.session, signOut: mocks.signOut, signIn: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, notFound: vi.fn() }));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("@/server/keycloak-session", () => ({ endKeycloakSession: vi.fn(async () => { throw new Error("redirect:keycloak"); }), startKeycloakSignIn: vi.fn() }));

const { isDemoSession, leaveIfDemo } = await import("@/server/demo-session");
const { createAccountFromDemoAction, signOutAction } = await import("@/server/auth-actions");
const { endKeycloakSession } = await import("@/server/keycloak-session");

beforeEach(() => {
  mocks.session = null;
  mocks.signOut.mockClear();
  mocks.redirect.mockClear();
  vi.mocked(endKeycloakSession).mockClear();
  vi.stubEnv("AUTH_DISABLED", "");
  vi.stubEnv("VERCEL", "");
});

describe("who is in the demo", () => {
  it("is a session marked demo, nothing else", async () => {
    expect(await isDemoSession()).toBe(false);
    mocks.session = { demo: false };
    expect(await isDemoSession()).toBe(false);
    mocks.session = { demo: true };
    expect(await isDemoSession()).toBe(true);
  });

  it("sends the demo away from the pages it does not have, and lets everyone else stay", async () => {
    await expect(leaveIfDemo()).resolves.toBeUndefined();
    mocks.session = { demo: true };
    await expect(leaveIfDemo()).rejects.toThrow("redirect:/");
  });
});

describe("leaving the demo", () => {
  it("signs out of the visit only and goes to the landing page, with no Keycloak logout", async () => {
    mocks.session = { demo: true };
    await expect(signOutAction()).rejects.toThrow("redirect:/");
    expect(mocks.signOut).toHaveBeenCalledWith({ redirect: false });
    expect(endKeycloakSession).not.toHaveBeenCalled();
  });

  it("ends the real session the usual way for everybody else", async () => {
    mocks.session = {};
    await expect(signOutAction()).rejects.toThrow("redirect:keycloak");
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("lets the demo visitor go and sign up, and touches nobody else's session", async () => {
    mocks.session = { demo: true };
    await expect(createAccountFromDemoAction()).rejects.toThrow("redirect:/login");
    expect(mocks.signOut).toHaveBeenCalledTimes(1);

    mocks.signOut.mockClear();
    mocks.session = {};
    await expect(createAccountFromDemoAction()).rejects.toThrow("redirect:/login");
    expect(mocks.signOut).not.toHaveBeenCalled();
  });
});
