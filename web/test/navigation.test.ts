import { describe, expect, it } from "vitest";
import { isCurrentItem, mobileNavigation, navigation, navigationGroups, settingsTabs } from "@/config/navigation";

const currentKeys = (pathname: string) => navigation.filter((item) => isCurrentItem(pathname, item)).map((item) => item.key);

describe("mobileNavigation", () => {
  it("keeps four pages in the phone bar, leaving the last slot for the menu", () => {
    expect(mobileNavigation.map((item) => item.href)).toEqual(["/", "/lancamentos", "/reserva", "/relatorios"]);
  });

  it("marks the menu as current only on the pages that are not in the bar", () => {
    const elsewhere = navigation.filter(({ href }) => !mobileNavigation.some((item) => isCurrentItem(href, item)));
    expect(elsewhere.map((item) => item.key)).toEqual(["agenda", "budget", "investments", "settings"]);
  });
});

describe("navigationGroups", () => {
  it("keeps what the app does apart from the settings, with every page once", () => {
    expect(navigationGroups.map(({ items }) => items.map((item) => item.key))).toEqual([["overview", "transactions", "agenda", "reports", "budget", "reserve", "investments"], ["settings"]]);
    expect(navigationGroups.flatMap((g) => g.items)).toEqual(navigation);
  });
});

describe("settings", () => {
  it("lists its tabs with the general ones last and opens the first", () => {
    expect(settingsTabs.map((tab) => [tab.label, tab.href])).toEqual([
      ["Contas", "/contas"],
      ["Cartões", "/cartoes"],
      ["Categorias", "/categorias"],
      ["Tags", "/tags"],
      ["Open Finance", "/open-finance"],
      ["Gerais", "/configuracoes"],
    ]);
    expect(navigation.find((item) => item.key === "settings")?.href).toBe("/contas");
  });

  it("is the only current item on its tabs and on their subpages", () => {
    for (const path of [...settingsTabs.map((tab) => tab.href), "/contas/3", "/cartoes/2", "/cartoes/2/detalhes"]) expect(currentKeys(path), path).toEqual(["settings"]);
  });

  it("is not current on the other pages, even when the address starts alike", () => {
    expect(currentKeys("/")).toEqual(["overview"]);
    expect(currentKeys("/orcamento/livre")).toEqual(["budget"]);
    expect(currentKeys("/contas-antigas")).toEqual([]);
    expect(currentKeys("/investimentos")).toEqual(["investments"]);
  });
});
