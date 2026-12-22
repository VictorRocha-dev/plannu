# Conta: nome, termos e exclusão

O nome da pessoa, o aceite dos termos e a exclusão da conta moram na API (módulo `identity`). O banco de controle do web (SQLite) deixa de ser dono disso. A decisão está no adendo de 2026-12-22 (03:40 UTC) de `brain/decisions/yelvo/2026-12-22-plannu-cobranca-na-api-e-painel.md`: 7 dias de armazenamento depois do pedido e então exclusão automática.

## Endpoints

| Rota | O que faz |
|---|---|
| `GET /me` | Quem é, o workspace da requisição, `terms` (versão aceita, versão em vigor, `acceptanceRequired`) e `account` (`state`: `ACTIVE`, `DELETION_SCHEDULED` ou `DELETING`, e a data da exclusão). Funciona com a conta agendada para exclusão. |
| `PATCH /me` | Troca o nome (espaços repetidos viram um, até 80 caracteres). |
| `POST /me/terms` | Grava a versão e a hora do aceite. Só a versão em vigor (`plannu.account.terms.version`) é aceita (409 se outra); aceitar de novo mantém a primeira hora. |
| `DELETE /me` | Cancela a assinatura no Asaas na hora, agenda a exclusão para daqui a 7 dias (`plannu.account.deletion.waiting-period`) e fecha a conta. |
| `POST /me/restore` | Desfaz o agendamento. 409 (`account_deleting`) se o servidor já começou a apagar. Sem agendamento, não faz nada. |

`PATCH /me`, `POST /me/terms`, `DELETE /me` e `POST /me/restore` ficam fora do bloqueio por assinatura (402): quem acabou de entrar ainda não assinou e precisa aceitar os termos, e quem deixou de pagar precisa poder sair.

Aceitar de novo: as versões são texto que ordena por data (`2026-12-23-preliminar`). `acceptanceRequired` é verdadeiro quando nada foi aceito ou o aceito é menor que o da configuração. Quem aceitou uma versão maior (termos revertidos) não precisa aceitar de novo. A API não bloqueia ninguém por termos: quem decide mandar para a tela de aceite é o web, lendo `GET /me`.

## Enquanto a exclusão está agendada

Toda requisição autenticada responde **403 problem+json** com `code: account_deletion_scheduled` e `deletionDate` (instante ISO), exceto:

- `GET /me`
- `GET /export/data` e `GET /export/transactions` (a pessoa leva os dados antes de perder)
- `POST /me/restore`

A lista é negada por padrão (`AccountGateInterceptor.ALLOWED`) e `AccountGateTests` percorre todos os endpoints mapeados: um endpoint novo nasce fechado. Vale para leituras também, e para o endpoint `/mcp`. Um segundo `DELETE /me` é uma requisição como as outras: recebe o 403 com a mesma data (a data nunca anda). O bloqueio vem antes do de assinatura: quem não paga e pediu para sair vê o aviso de exclusão, não o 402.

O login no Keycloak continua valendo até o fim, para a pessoa poder entrar, ver a data e restaurar.

**Restaurar** devolve a conta como estava. Uma exceção honesta: a assinatura foi cancelada no Asaas e o Asaas não reativa. O que já foi pago continua valendo até o último dia do período (`status: CANCELED`, acesso total até lá), e a pessoa assina de novo quando quiser, sem perder dia (a nova cobrança começa depois do período pago).

## O que o job faz

`AccountPurgeJob` acorda a cada `plannu.account.deletion.job-interval` (5 min) em cada instância e chama `AccountPurgeService.runOnce`. Para cada conta cuja data chegou:

1. Para o que age fora do banco (Asaas: cancela a assinatura se ainda houver; de novo, porque é barato e idempotente).
2. Remove o login no Keycloak (sessões e usuário) e anota a hora. Os dados esperam `token-grace` (10 min, no mínimo a vida do token de acesso do realm: 5 min): um token ainda vivo não pode criar uma conta nova e vazia para o mesmo usuário.
3. Cada módulo fecha os registros da própria pessoa (`AccountDeletionStep.closeRecords`): o billing guarda o que a lei exige (veja abaixo) e apaga o resto.
4. Para cada workspace em que a pessoa é a única integrante, cada módulo apaga suas linhas (`WorkspaceDataEraser`), uma transação por módulo, na ordem das chaves estrangeiras (`@Order`: ledger, investments, planning, agenda, preferences, accounts, catalog, billing). Os anexos: os arquivos saem antes das linhas.
5. Uma transação final (`identity_finish_deletion`): entrega os workspaces compartilhados, apaga os workspaces e o usuário e grava a linha de auditoria.

**Seguro com várias instâncias:** `identity_claim_due_deletions` usa `FOR UPDATE SKIP LOCKED` e um lease (`purge_retry_at`, 15 min): duas instâncias levam contas diferentes. **Retomável:** se o processo morre, o lease vence e a próxima rodada continua (todos os passos podem ser repetidos). **Idempotente:** repetir um passo não muda nada. A linha de `users` é a última coisa a sair e é o registro do que falta; não existe estado "meio apagado sem registro".

**Falha:** Keycloak ou Asaas fora, erro de banco. O job grava em `users.purge_last_error` só o nome da classe do erro (nunca mensagem, que pode ter dado pessoal), conta a tentativa e espera 5 min, 10, 20... até 6 h antes de tentar de novo. Os logs falam da exclusão pela referência aleatória (`deletion_ref`), nunca pela pessoa.

**Para acompanhar:** `SELECT purge_attempts, purge_last_error, purge_retry_at FROM users WHERE deletion_scheduled_for IS NOT NULL AND purge_started_at IS NOT NULL` (como dono do banco).

## Tabela nova com `workspace_id`

Toda tabela com `workspace_id` precisa ser apagada pelo módulo dono. Estenda `TableWorkspaceEraser` (lista as tabelas na ordem de exclusão) ou implemente `WorkspaceDataEraser`, com `@Order`. `ErasureCoverageTests` falha enquanto uma tabela nova não tiver dono (como o `ExportTablesTests` faz com a exportação), e `AccountPurgeTests` semeia todas as tabelas e confere que nada sobra. Se o módulo guarda algo fora do banco (arquivos), apague antes das linhas.

## Workspaces compartilhados e o último dono

Só entra na exclusão o workspace em que a pessoa é a única integrante. Se há mais gente:

- a pessoa sai (a linha de `workspace_members` é apagada) e o workspace com todos os dados fica com os outros;
- se ela era a única `OWNER`, quem já é dono continua, e se ninguém é, o integrante com a conta mais antiga vira `OWNER`: o workspace nunca fica sem dono;
- o que é só dela (a assinatura, o login, o registro de cobrança) é apagado ou reduzido de qualquer forma.

Hoje a API não tem convite: o caso existe no banco (e é testado), não numa tela. Os dados que a pessoa pôs num workspace compartilhado ficam com os outros integrantes; a política de privacidade precisa dizer isso quando existir convite.

## O que fica depois da exclusão

| O que | Onde | Para que serve | Até quando |
|---|---|---|---|
| Uma linha por assinatura Asaas que a conta já teve: id da assinatura, id do cliente no Asaas, plano, valor em centavos, último status, fim do período pago | `billing_retained_records` | Comprovar cobranças e receitas (obrigação tributária e contábil, LGPD art. 16, I e art. 7, II; prazo de 5 anos do CTN, arts. 173 e 174) e achar o pagador no Asaas, que guarda nome e CPF por conta própria | `retain_until` (5 anos depois da exclusão). **Nada apaga sozinho ainda**: limpar a mão ou criar um job quando o primeiro registro se aproximar da data |
| Os eventos do Asaas já tratados | `billing_events` | Não processar de novo um evento reentregue | Sem prazo definido (não têm nome nem e-mail; a referência externa é um id que não aponta mais para ninguém) |
| Uma linha de auditoria por exclusão: referência aleatória, hora do pedido, hora do fim, tentativas, quantos workspaces saíram e quantos ficaram com outros | `account_deletion_audit` | Provar que as exclusões acontecem, quando, e vigiar o job | Sem prazo (não identifica ninguém) |

Não ficam: nome, e-mail, CPF (a API nunca guardou), id do usuário, id do Keycloak, lançamentos, anexos, preferências, qualquer coisa do workspace. `AccountPurgeTests` varre todas as tabelas do banco atrás do id do Keycloak, do nome e do id do usuário depois da exclusão e exige zero.

Limites que a política de privacidade deve dizer com franqueza: o Asaas é outro controlador e guarda os dados do pagador pelo prazo das obrigações dele; excluir a conta no Plannu não apaga o login do Google da pessoa; um assistente de IA conectado perde o acesso quando o token vence (no máximo 5 minutos).

## Backups (infraestrutura)

O app não controla os backups, e o que a política pode prometer depende do que a infraestrutura fizer. O que dá para prometer com honestidade:

- O acesso fecha na hora do pedido e os dados saem do banco em produção 7 dias depois (mais alguns minutos: a rodada do job e a espera do token).
- Cópias de segurança podem conter os dados **até o backup mais antigo ser descartado**. A política deve citar um prazo fixo e curto (por exemplo, "até 30 dias") e ele precisa ser a retenção configurada de verdade, descartando sozinha. Esse número ainda não existe: depende da fase de infraestrutura.
- Não prometer "apagado de todos os lugares na hora" nem "apagado em exatamente 7 dias".

Restaurar um backup traz de volta pessoas já excluídas. A auditoria não guarda quem foi (de propósito), então depois de uma restauração é preciso refazer as exclusões: as contas cujo `keycloak_subject` não existe mais no Keycloak são as excluídas; agende a exclusão delas com `identity_schedule_deletion` (data de agora) e deixe o job apagar. Isso é procedimento de operação, não está automatizado.

## E-mails da conta

Quatro e-mails, em português, HTML e texto, com a mesma cara do link de acesso (cabeçalho azul, cartão branco, botão laranja):

| E-mail | Quando sai |
|---|---|
| Boas-vindas | Uma vez, na primeira aceitação dos termos (é o que termina de criar a conta; aceitar uma versão nova depois não repete) |
| Exclusão agendada | No `DELETE /me`: o dia em que os dados saem (horário de Brasília), como voltar atrás, como baixar os dados |
| Conta restaurada | No `POST /me/restore` que realmente restaurou (restaurar sem exclusão agendada não manda nada) |
| Conta excluída | No fim do job, na mesma transação que apaga a conta: é o último e-mail, e vai para o endereço que a conta tinha |

Nenhum traz valor, plano ou número de cobrança, nem rastreador, nem imagem remota: o botão é o endereço puro do app (`PLANNU_APP_URL`) e o cabeçalho mostra o nome em texto, a menos que `PLANNU_MAIL_LOGO_URL` aponte uma imagem (a do login fica em `<keycloak>/resources/.../img/plannu-logo.png`). O assunto nunca traz nome nem e-mail.

**Como sai.** O serviço publica um evento (`AccountMail`) na mesma transação da mudança (Spring Modulith guarda o evento em `event_publication`, o outbox do projeto), então o e-mail existe se, e somente se, a mudança foi gravada. Depois do commit, um listener assíncrono manda para o SMTP. Um erro do servidor de e-mail nunca falha nem atrasa a requisição.

- **Não repete.** Antes de chamar o SMTP o listener grava o id do evento em `account_mail_sent` (sem endereço nem nome) e só o dono dessa linha envia; se o SMTP recusa, a linha é devolvida. Um crash, uma nova tentativa ou uma segunda instância não mandam o mesmo e-mail duas vezes. O custo: um crash exatamente entre gravar a linha e terminar a chamada perde aquele e-mail (escolhido de propósito: perder um e-mail é melhor que mandar dois).
- **Tenta de novo.** `AccountMailRetryJob` (a cada 5 min) reenvia o que não terminou há mais de 5 min. Depois de 3 dias o que ainda falha é apagado, para um endereço não ficar no registro.
- **O endereço no registro.** O evento carrega o endereço (a pessoa pode já não existir quando o e-mail de exclusão sai). Por isso `spring.modulith.events.completion-mode=delete`: o evento concluído some do registro, e o que nunca concluiu some em 3 dias. Backups do banco guardam o que o banco tinha no momento, como qualquer outro dado.
- **Sem servidor de e-mail.** Sem `SMTP_HOST` nada sai e nada falha (uma linha de log por e-mail). Em desenvolvimento: `SMTP_HOST=localhost SMTP_PORT=1025` e a caixa é o Mailpit em http://localhost:8025.

| Variável | Padrão | Para quê |
|---|---|---|
| `SMTP_HOST` | vazio (desligado) | Servidor SMTP (o mesmo do Keycloak; `localhost` no desenvolvimento a partir do host, `mailpit` dentro do Docker) |
| `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` / `SMTP_STARTTLS` | `1025` / vazio / vazio / `false` | Porta e credenciais |
| `SMTP_FROM` | `Plannu <no-reply@plannu.local>` | Remetente |
| `PLANNU_APP_URL` | `http://localhost:5175` | Para onde vai o botão |
| `PLANNU_MAIL_LOGO_URL` | vazio | Logo do cabeçalho (vazio: o nome em texto) |

Testado com um Mailpit de verdade (`SmtpAccountMailerMailpitTests`): chega com HTML, texto, acentos e remetente. Em produção ainda falta SPF, DKIM e DMARC do domínio remetente, ou os e-mails vão para o spam.

## Keycloak: o cliente que apaga o login

A API chama a Admin REST API do Keycloak como conta de serviço do cliente confidencial `plannu-account-admin` (fluxo `client_credentials`; sem login por senha, sem fluxo de navegador). A conta de serviço **não** tem o papel `manage-users` (ele também deixa atribuir papéis, e com o id do papel `plannu-admin` a conta viraria administradora do Plannu: testado). Ela recebe só a permissão `manage` sobre usuários, pelas permissões administrativas finas v2 do Keycloak 26.8: apaga e encerra sessões, e **não** atribui papéis, não personifica ninguém, não mexe em clientes, papéis, grupos nem no realm. **O que não dá para impedir:** o Keycloak não tem um escopo só de apagar, e `manage` também edita o usuário. Quem roubasse o segredo poderia trocar o e-mail de uma conta e pedir um link de acesso para o novo endereço; trocar a senha também passa, mas o Plannu não usa senha. Por isso o segredo é de produção, fica só no servidor da API, e **os eventos de administração ficam ligados** (30 dias): cada chamada dessa conta aparece em Events, Admin events, com a operação, o tipo e o usuário alvo, e um `UPDATE` de usuário, que a API nunca faz (ela só encerra a sessão e apaga), é a marca de abuso. O token dura 5 minutos e fica em memória até 30 s antes de vencer.

Configuração da API:

| Variável | Padrão | Para quê |
|---|---|---|
| `PLANNU_KEYCLOAK_ADMIN_CLIENT_SECRET` | vazio | Segredo do cliente. **Vazio: o servidor sobe e `DELETE /me` responde 503**, em vez de agendar o que não consegue terminar |
| `PLANNU_KEYCLOAK_ADMIN_CLIENT_ID` | `plannu-account-admin` | Id do cliente |
| `PLANNU_KEYCLOAK_BASE_URL` | derivado de `AUTH_ISSUER_URI` | Endereço do Keycloak sem o realm |
| `PLANNU_ACCOUNT_DELETION_WAIT` | `7d` | Tempo entre o pedido e a exclusão |
| `PLANNU_ACCOUNT_PROTECTED_EMAILS` | `service-account-plannu-demo` | Contas que não podem ser excluídas (a da demo ao vivo; some a do dono). Compara sem diferenciar maiúsculas; o 403 é `account_protected` |
| `PLANNU_ACCOUNT_PROTECTED_CLIENTS` | `plannu-demo` | Clientes OAuth (o `azp` do token) cuja conta não pode ser renomeada nem excluída: `PATCH /me` e `DELETE /me` dão 403 `account_protected`. É o que protege a demo ao vivo, cujo token de conta de serviço não tem e-mail |
| `PLANNU_TERMS_VERSION` | `2026-12-23-preliminar` | Versão dos termos em vigor (a mesma do web em `config/legal.ts`) |

No realm do repositório (`realm-plannu.json`) o cliente nasce com `PLANNU_ACCOUNT_ADMIN_ENABLED=true` e `PLANNU_ACCOUNT_ADMIN_CLIENT_SECRET=<segredo>` no ambiente do Keycloak (padrão: desligado, para um segredo esquecido não deixar um cliente aberto). O import usa `IGNORE_EXISTING`: **num realm que já existe o arquivo é ignorado**, então o cliente se cria à mão:

Pelo console de administração do realm `plannu`:

1. Clients, Create client: tipo `OpenID Connect`, Client ID `plannu-account-admin`.
2. Capability config: **Client authentication ligado**, **Service accounts roles ligado**, e desligados Standard flow, Direct access grants, Implicit flow.
3. Credentials: copie o Client secret para `PLANNU_KEYCLOAK_ADMIN_CLIENT_SECRET` da API.
4. Service accounts roles: **não** atribua `realm-management manage-users`. As permissões vêm do script `infra/keycloak/account-admin-permissions.sh` (abaixo).
5. Client scopes: deixe o `basic`, o `roles` (leva o papel ao token) e acrescente **`kc-admin-api`** como Default. **Sem o `kc-admin-api` o Keycloak 26.8 responde 401 a toda chamada da Admin API** (a partir do 26.8.2 ela exige esse escopo e a audiência dele). Não adicione o mapper de audiência `plannu-api`: esse token só serve para o Keycloak, a API não deve aceitá-lo.

Pela linha de comando (`kcadm.sh`, já autenticado com `kcadm.sh config credentials ...`):

```bash
kcadm.sh create clients -r plannu -s clientId=plannu-account-admin -s publicClient=false \
  -s serviceAccountsEnabled=true -s standardFlowEnabled=false -s directAccessGrantsEnabled=false -s secret="$SEGREDO"
ID=$(kcadm.sh get clients -r plannu -q clientId=plannu-account-admin --fields id --format csv --noquotes)
SCOPE=$(kcadm.sh get client-scopes -r plannu --fields id,name --format csv --noquotes | grep kc-admin-api | cut -d, -f1)
kcadm.sh update clients/$ID/default-client-scopes/$SCOPE -r plannu
```

### Permissões e eventos (num realm que já existe ou num novo)

O realm do repositório já traz `adminPermissionsEnabled`, os eventos de administração ligados e a conta de serviço sem papel nenhum. Falta criar a permissão, e isso é um script idempotente (pode rodar de novo). **Em um realm que já existe, rode uma vez** (esta entrega não aplicou):

```bash
KC_URL=https://auth.exemplo.com KC_ADMIN=admin KC_ADMIN_PASSWORD='...' infra/keycloak/account-admin-permissions.sh plannu
```

Ele liga as permissões administrativas do realm, cria a política `account-admin-client` (o cliente) e a permissão `account-admin-manage-users` (escopo `manage` em todos os usuários), tira o papel `manage-users` da conta de serviço se estiver lá e liga os eventos de administração (sem os detalhes da representação, para não guardar e-mails; 30 dias). Enquanto o script não rodou a conta não pode nada, e `DELETE /me` responde 503 ou o job tenta de novo: falha fechada.

Os mesmos passos pelo console: Realm settings, ligar Admin permissions; Clients, `admin-permissions`, Authorization, Policies, criar uma política do tipo Client com `plannu-account-admin`; Permissions, criar uma permissão do tipo Scope sobre o tipo de recurso Users, escopo `manage`, com essa política; tirar o papel `manage-users` da conta de serviço; Realm settings, Events, Admin events settings, ligar Save events.

Conferir (feito num Keycloak 26.8.3 descartável, com o realm importado e o script rodado duas vezes, também a partir de um realm com o papel antigo): com o token `client_credentials`, `POST .../users/{id}/logout` e `DELETE .../users/{id}` dão 204 (de novo, 404, que a API aceita); atribuir `plannu-admin`, criar cliente e personificar dão 403; listar usuários dá 403 (a API não lista); trocar o e-mail dá 204 (o limite explicado acima). Os eventos `DELETE USER`, `ACTION USER`, `UPDATE USER` e `CREATE USER` apareceram em Admin events com o id do cliente.

## Contas que já existem

Nome e aceite de termos do banco de controle são dados de teste: não há importação. As colunas novas nascem vazias, então toda conta existente tem `terms.acceptanceRequired = true` e `account.state = ACTIVE`, e o login segue funcionando como antes (nada novo é exigido pela API). O nome vem do Keycloak na primeira entrada, como já vinha.

## O que o web precisa mudar

O `web/` não foi alterado por esta entrega: trocar o banco de controle por essas rotas mexe em `account-actions`, `session`, `control/**` e `tenancy/**`, que outras frentes também estão mudando. A lista exata:

1. **Ler a conta de `GET /me`**, não do SQLite: `name`, `terms.acceptanceRequired`, `terms.currentVersion`, `account.state` e `account.deletionScheduledFor`. Regenerar os tipos do OpenAPI depois de regenerar `contracts/openapi.yaml`.
2. **Criar conta**: `PATCH /me` com o nome e `POST /me/terms` com `terms.currentVersion` (o aceite grava versão e hora; o e-mail de boas-vindas sai daí).
3. **Aceitar termos novos**: se `terms.acceptanceRequired`, mandar para a tela de aceite (a API não bloqueia ninguém por termos; quem manda é o web). A versão em `web/src/config/legal.ts` (`TERMS_VERSION`) tem que ser a mesma de `PLANNU_TERMS_VERSION`.
4. **Nome na conta**: `PATCH /me` (400 com `errors.name` se vazio ou maior que 80).
5. **Excluir minha conta**: `DELETE /me` (mantém o campo de confirmar digitando). Texto: os dados ficam 7 dias, dá para voltar atrás e baixar uma cópia, depois somem; a assinatura é cancelada na hora e o período pago vale até o fim; só ficam os registros de cobrança que a lei manda guardar. **Não encerrar a sessão do Keycloak** depois do pedido: a pessoa precisa entrar para ver a data e voltar atrás. Tratar 503 (Asaas ou exclusão indisponível: nada foi agendado, tentar de novo) e 403 `account_protected` (conta do dono ou da demo; substitui a checagem local de "conta do dono").
6. **Página da conta aguardando exclusão**: qualquer resposta 403 com `code == "account_deletion_scheduled"` (traz `deletionDate`) leva para essa página, que mostra a data, o botão **Voltar atrás** (`POST /me/restore`, 409 `account_deleting` se o servidor já começou a apagar: dizer que não dá mais) e **Baixar meus dados** (`GET /export/data` e `GET /export/transactions`, as únicas rotas, além de `GET /me`, que a API aceita nesse estado).
7. **Remover** o uso da tabela `users` do banco de controle e o fluxo `?conta=excluida`.
8. **Política de privacidade** (`/privacidade`): 7 dias, o que fica (tabela acima), a promessa honesta sobre backups (seção Backups) e que o Asaas guarda os dados do pagador por conta própria.
