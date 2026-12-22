# Painel de administração (API)

Endpoints só de leitura sob `/admin/**`, para o dono do servidor ver assinaturas, quem usa e a saúde da API. As telas são feitas à parte.

## Quem pode usar

O token precisa trazer o papel de realm **`plannu-admin`** do Keycloak. Sem ele, qualquer rota sob `/admin` responde **403** (problem+json), inclusive uma rota que ainda não existe. Cada leitura da lista de pessoas deixa uma linha de log (quem leu, sem o texto buscado): a regra é negar por padrão, na configuração de segurança, e não em cada controller.

O papel está em `infra/keycloak/realm-plannu.json` junto com o mapper `plannu-realm-roles`, que coloca os papéis de realm do usuário no claim `roles` do access token só no cliente `plannu-web`. A API lê só esse claim e, além do papel, exige que o token tenha sido emitido para o `plannu-web` (claim `azp`): um token do app ou do MCP nunca abre `/admin`, mesmo com o papel.

### Dar o papel a um usuário

1. Um realm novo já nasce com o papel e o mapper (importação do JSON). Num realm que já existe, o import é ignorado (`IGNORE_EXISTING`): crie o papel e o mapper à mão, uma vez.
   - Realm roles > Create role > `plannu-admin`.
   - Clients > `plannu-web` (somente ele) > Client scopes > `plannu-web-dedicated` > Add mapper > By configuration > **User Realm Role**: Name `plannu-realm-roles`, Token Claim Name `roles`, Multivalued ligado, Claim JSON Type String, Add to access token ligado.
2. Users > o usuário > Role mapping > Assign role > `plannu-admin`.
3. O usuário sai e entra de novo (o access token dura 5 minutos e o papel vai nele).

Para conferir: decodifique o access token; deve haver `"roles": ["plannu-admin", ...]`.

## Endpoints

| Endpoint | O que devolve |
| --- | --- |
| `GET /admin/subscriptions/summary` | contas por status, receita mensal esperada em centavos (só `ACTIVE`; plano anual conta 1/12), períodos pagos que terminam em 7 dias (`periodsEndingInSevenDays`: renovação a vencer, ou cancelada prestes a perder o acesso), contas novas por dia nos últimos 30 |
| `GET /admin/subscriptions/cancellations` | os 50 cancelamentos mais recentes com motivo ou comentário: dia, plano, motivo e texto, sem dizer de quem é |
| `GET /admin/users?search=&sort=&order=&page=&size=` | página de pessoas. `sort`: `name`, `email`, `createdAt`, `lastSeenAt`, `plan`, `status`, `endsAt`, `transactions`, `attachmentBytes`. `order`: `ASC` ou `DESC`. `page` começa em 0, `size` vai até 100 |
| `GET /admin/grants` | e-mails com acesso gratuito: `{id, email, note, endsOn, createdAt, createdBy, inUse, payingToo, active, paidStatus, paidUntil}` |
| `POST /admin/grants` | `{email, note?, endsOn?}`. Idempotente (o mesmo e-mail atualiza observação e fim). Responde 201 com a liberação; `payingToo: true` se a pessoa já paga (a assinatura não é cancelada). Vale na hora, também para conta que já existe. 400 e-mail inválido, 409 acima de 500 |
| `DELETE /admin/grants/{id}` | 204 sempre (idempotente). A pessoa volta ao que tinha: sem assinatura (`NONE`) ou a assinatura paga que manteve |
| `GET /admin/server` | CPU do processo e do host, memória (heap e host), disco, banco (tamanho e maiores tabelas), pool de conexões, requisições, latência média e p95, taxa de erro, uptime e versão |

Cada item de `/admin/users` traz `courtesy` (`OWNER`, `GRANTED`, `CONFIGURATION` ou vazio). `OWNER` aparece para a conta que já usou o app com o papel de dono. As liberações ficam em `courtesy_grants` (V12), que o papel da aplicação não lê direto: só pelas funções `SECURITY DEFINER`. Criar e remover deixam uma linha de log (quem, o quê, e-mail mascarado `a***@dominio`); o dono, com o papel em token do `plannu-web`, nunca paga.

Latência e erros: contagem e média desde o início do processo; o p95 olha os últimos 30 minutos. Taxa de erro = respostas 5xx ou exceções sobre o total.

## O que o painel nunca mostra

Valores, saldos, descrições, nomes de arquivo nem CPF. O cruzamento entre workspaces (que o RLS proíbe de propósito) sai só de funções `SECURITY DEFINER` do banco (`admin_*`, em `V7__billing_and_admin.sql`), com `search_path` fixo, `EXECUTE` revogado de `PUBLIC` e resultado limitado a contagens, bytes e datas. Para o dono do banco enxergar as linhas dentro dessas funções, a V7 cria a política `owner_read` (só `SELECT`) em `subscriptions`, `transactions`, `attachments` e `subscription_asaas_ids`. Não é um papel com `BYPASSRLS`.

O último acesso (`users.last_seen_at`) é gravado pela função de provisionamento, no máximo uma vez por hora por usuário.

## Proteção do banco na subida

A API se recusa a subir se o usuário do banco com que ela conecta (`DB_USER`) for superusuário, tiver `BYPASSRLS` ou for dono de alguma tabela, porque isso cancelaria o isolamento entre contas sem aviso (`DatabaseRoleGuard`). Use `plannu_app` para rodar e o dono (`DB_MIGRATION_USER`) só para o Flyway.
