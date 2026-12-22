# Contas e isolamento

O web não tem banco de dados. Os dados financeiros de cada pessoa ficam na API (Postgres, isolados por usuário com RLS) e a **conta** também: nome, aceite dos termos, estado da exclusão e assinatura moram na API (módulo `identity` e `billing`). A identidade é do Keycloak.

## Como o código identifica a pessoa

- A sessão é do Auth.js (cookie JWT criptografado) e carrega os tokens do Keycloak; o `sub` é o usuário do Keycloak. O web lê o resto em `GET /me` (`src/server/api/me.ts`), com uma memória curta (10 s) que é limpa a cada mudança (`forgetAccount`).
- `requireUser()` (`src/server/session.ts`) é a única verificação: sessão válida, termos em vigor aceitos e conta que não espera a exclusão. Lança `UnauthorizedError` com o motivo (`signed-out`, `terms`, `new-terms`, `deleting`). Páginas usam `pageUser()` (redireciona para `/login`, `/criar-conta`, `/termos/aceitar` ou `/conta/exclusao`), Route Handlers usam `authorize()` (`route-guard.ts`, também faz o rate limit) e as server actions de `server/api` passam por `api/action.ts`.
- Com `AUTH_DISABLED=true` (só fora de produção) o app usa o token de teste do harness e não passa pelo Keycloak.

## Quem pode criar conta

Não é mais uma regra do web (`SIGNUP_MODE` e `ALLOWED_EMAILS` deixaram de existir). Quem decide é o realm do Keycloak: cadastro aberto ou fechado, provedores de identidade e e-mail verificado (o web só aceita e-mail verificado). A API cria a conta na primeira chamada.

## Ciclo de vida

- **Primeiro login**: a API cria o usuário e o espaço pessoal. Depois a pessoa passa por **Criar conta** (`PATCH /me` com o nome e `POST /me/terms` com a versão em vigor).
- **Termos novos**: se `terms.acceptanceRequired`, a pessoa vê `/termos/aceitar` (o que mudou e a mesma caixa de aceite). A versão do web (`TERMS_VERSION` em `config/legal.ts`) tem de ser igual à `PLANNU_TERMS_VERSION` da API.
- **Excluir minha conta**: `DELETE /me` agenda a exclusão para daqui a 7 dias (veja `docs/account-deletion.md`). A sessão continua; toda página leva a `/conta/exclusao`, onde há "Voltar atrás" (`POST /me/restore`), "Baixar meus dados" e "Sair". A conta do dono e a do demo não podem ser excluídas (a API responde `account_protected`).

## Segurança

- Proxy: tudo exige sessão, menos `/login`, `/api/auth/*`, `/termos`, `/privacidade` e `/precos`. Termos e exclusão são conferidos nas páginas e ações (`GET /me`), não no proxy.
- Cabeçalhos em `next.config.ts` (HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`); CSP com nonce por requisição no proxy (o script do tema usa o nonce).
- A validação de entrada dos dados é da API.
- Rate limit em memória (`src/server/rate-limit.ts`, trocável por um store compartilhado) no login, anexos, importações, exportação e rotas de mercado.
