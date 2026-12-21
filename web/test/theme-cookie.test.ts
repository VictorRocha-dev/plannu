import { describe, expect, it } from "vitest";
import { parseThemeCookie, serializeThemeCookie } from "@/lib/theme-cookie";

describe("theme cookie", () => {
  it("reads dark and light among other cookies", () => {
    expect(parseThemeCookie("a=1; plannu_theme=dark; b=2")).toBe("dark");
    expect(parseThemeCookie("plannu_theme=light")).toBe("light");
  });

  it("ignores a missing or unknown value", () => {
    expect(parseThemeCookie("")).toBeNull();
    expect(parseThemeCookie("a=1")).toBeNull();
    expect(parseThemeCookie("plannu_theme=purple")).toBeNull();
  });

  it("writes path, one year, SameSite=Lax and no Domain or Secure by default", () => {
    expect(serializeThemeCookie("dark")).toBe("plannu_theme=dark; path=/; max-age=31536000; SameSite=Lax");
  });

  it("adds Domain and Secure when configured", () => {
    expect(serializeThemeCookie("light", { domain: " .plannu.com.br ", secure: true })).toBe(
      "plannu_theme=light; path=/; max-age=31536000; SameSite=Lax; Domain=.plannu.com.br; Secure",
    );
    expect(serializeThemeCookie("light", { domain: "" })).not.toContain("Domain");
  });
});
