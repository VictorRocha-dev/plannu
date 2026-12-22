# Contas e dados por usuário

Cada usuário tem um banco de dados só dele. Um banco central, o de **controle**, guarda quem são os usuários e onde está o banco de cada um.

## Bancos

| Banco | Local (desenvolvimento) | Produção (Vercel) |
|---|---|---|
| Controle | `data/control.db` (ou `CONTROL_DATABASE_URL=file:...`) | Turso: `CONTROL_DATABASE_URL`, `CONTROL_AUTH_TOKEN` |
| Usuário | `data/users/<id>.db`, ao lado do controle | Turso: um banco por usuário no grupo `TURSO_GROUP`, criado pela Platform API (`TURSO_API_TOKEN`, `TURSO_ORG`), com token próprio em `user_db_tokens` |
| Dono | o banco de antes das contas, adotado como está: `data/plannu.db`, `PLANNU_DB` ou `TURSO_DATABASE_URL` | idem |

Tabelas do controle (`src/server/control/schema.ts`, migrações próprias): `users`, `subscriptions`, `billing_events` (contrato com o módulo de cobrança), `verification_tokens` (links de acesso por e-mail), `user_db_tokens` e os dados de mercado compartilhados (`market_cache`, `market_rates`). As tabelas de mercado antigas dos bancos de usuário ficam sem uso.

## Como o código acha o banco

- `requireUser()` (`src/server/session.ts`) é a única verificação: sessão válida, usuário ativo no controle e termos aceitos. Lança `UnauthorizedError`. Páginas usam `pageUser()` (redireciona), Route Handlers usam `authorize()` (`route-guard.ts`, também faz o rate limit) e as server actions passam por `action-guard.ts`.
- `getDb()`/`getQ()` (`src/server/db.ts`) devolvem o banco do usuário da requisição. Os clientes ficam num LRU (32 por processo); cada banco é migrado uma vez por processo, com backup antes se for arquivo local com dados, e o backup diário continua.
- Scripts e testes passam o banco explicitamente: `runWithDb(db, fn)` ou `useDatabase(db)`.
- Dados de mercado: `market/store.ts` usa `marketQ(q)`, que leva as consultas do banco do usuário para o controle.
- Com `AUTH_DISABLED=true` (só fora de produção) o app age como o dono (`OWNER_EMAIL`); sem a linha dele no controle, usa o banco de antes das contas.

## Ciclo de vida

- **Primeiro login** (Google ou link por e-mail, conforme `SIGNUP_MODE`): cria a linha em `users`, a assinatura `trialing` por 7 dias e o banco, já migrado. Idempotente. Depois o usuário passa por **Criar conta** (nome e aceite dos termos, gravando `terms_accepted_at` e `terms_version`).
- **Excluir minha conta**: marca o usuário `deleted` (apaga nome e foto), remove o banco e os backups locais. O e-mail fica, para não repetir o teste grátis; quem volta ganha um banco novo e aceita os termos de novo. A conta do dono nunca é excluída.
- **Limpeza de testes vencidos**: `deleteUserDatabase(userId)` em `src/server/tenancy/service.ts` (marque o usuário antes).
- No Windows, um arquivo aberto pelo libSQL fica travado até o servidor parar: a exclusão esvazia o banco na hora e o arquivo vazio sai depois.

## Adotar o banco atual (dono)

```
npm run tenancy:adopt
```

Lê `OWNER_EMAIL` e o banco de antes (`PLANNU_DB`/`TURSO_DATABASE_URL`) do ambiente ou do `.env.local`. Só escreve no controle; nenhuma linha do banco do dono é lida ou alterada. Pode rodar de novo.

## Segurança

- Proxy: tudo exige sessão, menos `/login`, `/api/auth/*`, `/termos`, `/privacidade`, `/precos` e `/api/billing/webhook`. Sessão sem termos aceitos só chega a `/criar-conta`.
- Cabeçalhos em `next.config.ts` (HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`); CSP com nonce por requisição no proxy (o script do tema usa o nonce).
- Entrada das server actions validada com zod (`src/server/validation.ts`), com limites de tamanho e quantidade.
- Rate limit em memória (`src/server/rate-limit.ts`, trocável por um store compartilhado) no login, anexos, importações, exportação e rotas de mercado.
