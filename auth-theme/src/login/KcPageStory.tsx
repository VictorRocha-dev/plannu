import type { DeepPartial } from "keycloakify/tools/DeepPartial";
import { createGetKcContextMock } from "keycloakify/login/KcContext";
import { themeNames, kcEnvDefaults } from "../kc.gen";
import type { KcContext, KcContextExtension, KcContextExtensionPerPage } from "./KcContext";
import KcPage from "./KcPage";

const kcContextExtension: KcContextExtension = {
  themeName: themeNames[0],
  properties: { ...kcEnvDefaults },
};
const kcContextExtensionPerPage: KcContextExtensionPerPage = {
  "view-email.ftl": {},
  "login-oauth-grant.ftl": { user: { email: "victor@exemplo.com" } },
};

export const { getKcContextMock } = createGetKcContextMock({
  kcContextExtension,
  kcContextExtensionPerPage,
  overrides: {
    locale: { currentLanguageTag: "pt-BR" },
    realm: { displayName: "Plannu" },
  },
  overridesPerPage: {},
});

export function createKcPageStory<PageId extends KcContext["pageId"]>(params: { pageId: PageId }) {
  const { pageId } = params;

  function KcPageStory(props: { kcContext?: DeepPartial<Extract<KcContext, { pageId: PageId }>> }) {
    const kcContextMock = getKcContextMock({ pageId, overrides: props.kcContext });
    return <KcPage kcContext={kcContextMock} />;
  }

  return { KcPageStory };
}
