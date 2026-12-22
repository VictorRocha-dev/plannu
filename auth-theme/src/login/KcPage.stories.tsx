import type { Meta, StoryObj } from "@storybook/react-vite";
import { createKcPageStory } from "./KcPageStory";

const google = { alias: "google", displayName: "Google", loginUrl: "#", providerId: "google", iconClasses: "" };

const { KcPageStory: LoginUsername } = createKcPageStory({ pageId: "login-username.ftl" });
const { KcPageStory: ViewEmail } = createKcPageStory({ pageId: "view-email.ftl" });
const { KcPageStory: Register } = createKcPageStory({ pageId: "register.ftl" });
const { KcPageStory: Info } = createKcPageStory({ pageId: "info.ftl" });
const { KcPageStory: Error } = createKcPageStory({ pageId: "error.ftl" });
const { KcPageStory: LogoutConfirm } = createKcPageStory({ pageId: "logout-confirm.ftl" });
const { KcPageStory: VerifyEmail } = createKcPageStory({ pageId: "login-verify-email.ftl" });

const meta = { title: "login", parameters: { layout: "fullscreen" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Login: Story = { render: () => <LoginUsername kcContext={{ social: { providers: [google] } }} /> };
export const LoginWithError: Story = {
  render: () => <LoginUsername kcContext={{ social: { providers: [google] }, messagesPerField: { existsError: () => true, getFirstError: () => "Informe um e-mail válido." } as never }} />,
};
export const LoginWithoutGoogle: Story = { render: () => <LoginUsername kcContext={{ social: { providers: [] } }} /> };
export const CheckYourEmail: Story = { render: () => <ViewEmail kcContext={{ auth: { attemptedUsername: "victor@exemplo.com" } as never }} /> };
export const CreateAccount: Story = { render: () => <Register /> };
export const InfoPage: Story = { render: () => <Info kcContext={{ messageHeader: "Tudo certo", message: { type: "success", summary: "Sua conta foi atualizada." } }} /> };
export const ErrorPage: Story = { render: () => <Error kcContext={{ message: { type: "error", summary: "Este link de acesso expirou. Peça um novo." } }} /> };
export const SignOut: Story = { render: () => <LogoutConfirm /> };
export const VerifyEmailPage: Story = { render: () => <VerifyEmail /> };

const { KcPageStory: OauthGrant } = createKcPageStory({ pageId: "login-oauth-grant.ftl" });
export const ConsentAssistant: Story = {
  render: () => (
    <OauthGrant
      kcContext={{
        client: { clientId: "plannu-mcp", name: "Plannu MCP (AI assistants)" } as never,
        oauth: { code: "x", client: "plannu-mcp", clientScopesRequested: [{ consentScreenText: "Ler e alterar os seus dados do Plannu." }] },
      }}
    />
  ),
};
