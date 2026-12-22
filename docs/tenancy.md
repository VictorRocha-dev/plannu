# Contas (banco de controle)

Os dados financeiros de cada usuário ficam na API (Postgres, isolados por usuário). O app web guarda só o banco de **controle**: quem são os usuários, o aceite dos termos, a assinatura e os eventos de cobrança. Nenhum banco por usuário é criado no cadastro.

## Banco de controle

| Local (desenvolvimento) | Produção (Vercel) |
|---|---|
| `data/control.db` (ou `CONTROL_DATABASE_URL=file:...`) | Turso: `CONTROL_DATABASE_URL`, `CONTROL_AUTH_TOKEN` |

Tabelas (`src/server/control/schema.ts`, migrações próprias): `users`, `subscriptions`, `billing_events` (contrato com o módulo de cobrança), `verification_tokens`, `user_db_tokens`, `market_cache` e `market_rates`. As três últimas ficaram sem uso (a migração não as remove); `users.db_ref` fica vazio para quem se cadastra agora e só marca o banco anterior às contas do dono.

## Como o código identifica o usuário

- `requireUser()` (`src/server/session.ts`) é a única verificação: sessão válida, usuário ativo no controle e termos aceitos. Lança `UnauthorizedError`. Páginas usam `pageUser()` (redireciona), Route Handlers usam `authorize()` (`route-guard.ts`, também faz o rate limit) e as server actions de `server/api` passam por `api/action.ts`.
- Com `AUTH_DISABLED=true` (só fora de produção) o app age como o dono (`OWNER_EMAIL`).

## Ciclo de vida

- **Primeiro login** (Google ou link por e-mail, conforme `SIGNUP_MODE`): cria a linha em `users` e a assinatura `trialing` por 7 dias. Idempotente. Depois o usuário passa por **Criar conta** (nome e aceite dos termos, gravando `terms_accepted_at` e `terms_version`).
- **Excluir minha conta**: marca o usuário `deleted` (apaga nome e foto). O e-mail fica, para não repetir o teste grátis; quem volta aceita os termos de novo. A conta do dono nunca é excluída. Os dados na API não são apagados por este caminho ainda.

## Adotar o banco atual (dono)

```
npm run tenancy:adopt
```

Lê `OWNER_EMAIL` do ambiente ou do `.env.local` e registra o dono no controle com assinatura `comp`. Só escreve no controle. Pode rodar de novo.

## Segurança

- Proxy: tudo exige sessão, menos `/login`, `/api/auth/*`, `/termos`, `/privacidade`, `/precos` e `/api/billing/webhook`. Sessão sem termos aceitos só chega a `/criar-conta`.
- Cabeçalhos em `next.config.ts` (HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`); CSP com nonce por requisição no proxy (o script do tema usa o nonce).
- A validação de entrada dos dados é da API.
- Rate limit em memória (`src/server/rate-limit.ts`, trocável por um store compartilhado) no login, anexos, importações, exportação e rotas de mercado.
