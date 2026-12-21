import { i18nBuilder } from "keycloakify/login";
import type { ThemeName } from "../kc.gen";

// Shown when a sign-in link was already used or has expired.
const EXPIRED_PT = "Este link já foi usado ou expirou. Peça um novo link para entrar.";
const EXPIRED_EN = "This link was already used or has expired. Ask for a new link to sign in.";

/** @see https://docs.keycloakify.dev/features/i18n */
const { useI18n, ofTypeI18n } = i18nBuilder
  .withThemeName<ThemeName>()
  .withCustomTranslations({
    "pt-BR": {
      plannuLoginTitle: "Entrar",
      plannuLoginSubtitle: "Use sua conta Google ou receba um link de acesso por e-mail.",
      plannuGoogle: "Entrar com Google",
      plannuOr: "ou",
      plannuEmail: "E-mail",
      plannuEmailPlaceholder: "voce@exemplo.com",
      plannuSendLink: "Receber link de acesso",
      plannuCheckEmailTitle: "Confira seu e-mail",
      plannuCheckEmailBody: "Enviamos um link de acesso para {0}. Abra o e-mail e clique no link para entrar. Ele vale por 24 horas e funciona uma vez.",
      plannuCheckEmailHint: "Não chegou? Veja a caixa de spam.",
      plannuResend: "Reenviar link",
      plannuUseOtherEmail: "Usar outro e-mail",
      plannuTermsPrefix: "Ao continuar, você concorda com os",
      plannuTerms: "Termos de uso",
      plannuTermsAnd: "e com a",
      plannuPrivacy: "Política de privacidade",
      plannuRegisterSubtitle: "Falta pouco. Preencha seus dados para começar.",
      plannuBackToLogin: "Voltar para o login",
      registerTitle: "Criar conta",
      doRegister: "Criar conta",
      backToLogin: "Voltar para o login",
      logoutConfirmTitle: "Sair",
      expiredActionMessage: EXPIRED_PT,
      expiredActionTokenNoSessionMessage: EXPIRED_PT,
      expiredActionTokenSessionExistsMessage: EXPIRED_PT,
    },
    en: {
      plannuLoginTitle: "Sign in",
      plannuLoginSubtitle: "Use your Google account or get a sign-in link by e-mail.",
      plannuGoogle: "Sign in with Google",
      plannuOr: "or",
      plannuEmail: "E-mail",
      plannuEmailPlaceholder: "you@example.com",
      plannuSendLink: "Get a sign-in link",
      plannuCheckEmailTitle: "Check your e-mail",
      plannuCheckEmailBody: "We sent a sign-in link to {0}. Open the e-mail and click the link to sign in. It is valid for 24 hours and works once.",
      plannuCheckEmailHint: "Did not arrive? Check your spam folder.",
      plannuResend: "Resend link",
      plannuUseOtherEmail: "Use another e-mail",
      plannuTermsPrefix: "By continuing, you agree to the",
      plannuTerms: "Terms of use",
      plannuTermsAnd: "and the",
      plannuPrivacy: "Privacy policy",
      plannuRegisterSubtitle: "Almost there. Fill in your details to get started.",
      plannuBackToLogin: "Back to sign in",
      registerTitle: "Create account",
      doRegister: "Create account",
      backToLogin: "Back to sign in",
      logoutConfirmTitle: "Sign out",
      expiredActionMessage: EXPIRED_EN,
      expiredActionTokenNoSessionMessage: EXPIRED_EN,
      expiredActionTokenSessionExistsMessage: EXPIRED_EN,
    },
  })
  .build();

type I18n = typeof ofTypeI18n;

export { useI18n, type I18n };
