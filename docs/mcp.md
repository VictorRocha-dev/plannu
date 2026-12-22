# Plannu no seu assistente (MCP)

O Plannu tem um servidor MCP dentro da própria API. Com ele, a pessoa conversa com Claude (ou outro assistente) e o assistente configura e lança tudo no Plannu: contas, cartões, categorias, tags, lançamentos, parcelas, recorrências, transferências, faturas, orçamento, reserva, agenda, investimentos, extratos e relatórios.

Não existe um segundo sistema: cada ferramenta chama os mesmos serviços das telas e da API REST, com as mesmas regras, as mesmas mensagens de erro (em português) e o mesmo isolamento por workspace.

## Endereço e protocolo

| Item | Valor |
|---|---|
| Endpoint | `POST https://<api>/mcp` |
| Transporte | Streamable HTTP, **stateless** (sem sessão no servidor) |
| Autenticação | OAuth 2.1: o Keycloak é o servidor de autorização, a API é o servidor de recursos |
| Metadados (RFC 9728) | `GET https://<api>/.well-known/oauth-protected-resource/mcp` |
| Sem token | `401` com `WWW-Authenticate: Bearer resource_metadata="..."` |
| Token do app web ou mobile | `401` (o `aud` do `/mcp` é `plannu-mcp`, não `plannu-api`) |
| Token do assistente na API REST | `401` (a API REST só aceita `aud: plannu-api`) |
| Conta de demonstração | `403 access_denied` |

O token é validado como no REST (assinatura e emissor), mas com **audiência própria**, `plannu-mcp` (`PLANNU_MCP_AUDIENCE`). O workspace sai do usuário do token, como hoje. Fora o `/mcp`, nada mudou nas rotas existentes.

## Conectar no Claude (conector personalizado)

1. Em Claude, abra **Configurações > Conectores > Adicionar conector personalizado**.
2. URL do servidor: `https://<api>/mcp`.
3. Não preencha mais nada: o assistente se registra sozinho e recebe o cliente `plannu-mcp` (veja abaixo). Sem o proxy de login (desenvolvimento local), preencha **OAuth Client ID** com `plannu-mcp` e deixe o secret vazio. Esse cliente é público, usa PKCE S256 e já vem no realm (`infra/keycloak/realm-plannu.json`) com os redirects `https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback` e `http://localhost/callback` / `http://127.0.0.1/callback` (Claude Code, qualquer porta).
4. Clique em conectar: o Claude abre o login do Plannu (Google ou e-mail) e, em seguida, a **tela de consentimento** do Keycloak, que diz em português o que o assistente poderá ler e alterar. A pessoa autoriza e volta.
5. No Claude Code: `claude mcp add --transport http plannu https://<api>/mcp` e depois `/mcp` para autenticar.

Para começar, peça: "Use o plannu_overview e me diga o que falta configurar". Essa ferramenta devolve a data de hoje, o workspace e um resumo de cada área (contas com saldo, cartões com fatura e limite, mês, orçamento, reserva, investimentos, agenda e a situação do guia de primeiro uso).

### Como o assistente se registra sozinho

O Claude tenta o registro dinâmico (DCR, RFC 7591) quando ninguém informa um Client ID. Quem responde é o proxy de login (`infra/proxy/assistant-registration.conf`), sempre com o mesmo cliente `plannu-mcp`. O pedido não chega ao Keycloak. Assim:

- ninguém de fora cria clientes no Keycloak, e cada conexão não deixa um cliente novo para trás (o Claude registra um por conexão);
- continuam valendo a tela de consentimento, o PKCE, a audiência própria e a lista fechada de endereços de retorno. Um assistente com outro endereço de retorno é barrado pelo Keycloak no login: para aceitá-lo, acrescente o endereço ao cliente no realm e à resposta do proxy.

A API anuncia os escopos que o assistente deve pedir (`PLANNU_MCP_REQUEST_SCOPES`, por padrão `openid,profile,email`), no `401` e nos metadados. Sem isso, o Claude pede todos os escopos que o Keycloak anuncia, e o login falha com `invalid_scope`, porque o `plannu-mcp` não tem todos.

### Por que um cliente pré-registrado e não registro dinâmico no Keycloak

A especificação MCP (2025-11-25) aceita três jeitos de o cliente se identificar: cliente pré-registrado, Client ID Metadata Document (CIMD) e Dynamic Client Registration (DCR). No Keycloak 26.8, CIMD é recurso experimental (`--features=cimd`, exige perfil de cliente com executor e política de domínios confiáveis) e a audiência por `resource` (RFC 8707) também é experimental (`--features=resource-indicators`). Sem isso, o Keycloak ignora o parâmetro `resource`, e por isso o `plannu-mcp` tem um mapper fixo de audiência `plannu-mcp`. Pré-registrado é o jeito estável hoje e não pede nenhuma flag.

Quando esses recursos saírem do experimental, dá para ligar CIMD/DCR sem mudar a API: ela só confere assinatura, emissor e audiência.

## Segurança

- **Cliente isolado.** O `plannu-mcp` exige consentimento (`consentRequired`), porque o redirect do Claude (`claude.ai/api/mcp/auth_callback`) é compartilhado por todos os conectores: sem a tela, um conector malicioso, com a pessoa já logada no Plannu, receberia um token sem ela perceber. O token dele tem audiência `plannu-mcp` e não leva a claim `roles`: abre o `/mcp` e nunca a API REST (e o token do app web nunca abre o `/mcp`). A tela de consentimento usa o tema de login do Keycloak (`auth-theme`); **ainda não existe a página `login-oauth-grant`** no tema, então hoje ela aparece com o visual padrão do Keycloak.
- **Conta de demonstração** recusada no `/mcp` (`403`), por e-mail: `PLANNU_MCP_DENIED_EMAILS` (separado por vírgula), que por padrão usa `plannu.demo.email` quando existir.
- Escopo opcional: `PLANNU_MCP_SCOPE` (vazio por padrão). Se você criar no Keycloak um client scope `mcp:tools` e colocá-lo nos clientes, defina `PLANNU_MCP_SCOPE=mcp:tools`: a API passa a exigir o escopo (`403 insufficient_scope` sem ele) e o anuncia nos metadados e no `401`. O escopo não está no `realm-plannu.json` de propósito: o import do Keycloak, ao receber a lista `clientScopes`, deixa de criar os escopos padrão (`profile`, `email`, `roles`...). Crie-o no console (Client scopes > Create) e adicione ao `plannu-mcp`; antes disso, não ative.
- Atrás de proxy ou CDN, defina `PLANNU_MCP_RESOURCE_URL=https://<api-publica>/mcp`. O campo `resource` dos metadados precisa ser exatamente a URL que o cliente conectou, com o caminho.
- O servidor de autorização precisa ser alcançável pela internet (o Claude chama o Keycloak a partir dos servidores da Anthropic, com limite de 10 s por chamada).
- **Assinatura**: a trava `402 subscription_required` do REST bloqueia por método HTTP, e o `/mcp` é sempre POST. Por isso cada ferramenta que grava passa por `WriteGuard.requireFullAccess()` (módulo billing). Sem assinatura ativa (e sem cortesia), a conta só lê. O teste `McpBillingTests` percorre todas as ferramentas registradas que não são só de leitura, monta os argumentos pelo schema de cada uma e falha se alguma não responder `402`: uma ferramenta nova sem a trava não passa. Quem está só com leitura continua lendo tudo e recebe o mesmo `402` com o código `subscription_required` ao gravar.
- **Texto vindo de fora é dado, não instrução.** Descrições de lançamentos, nomes de contas e notas podem ter sido digitados por terceiros ou vir do banco. As descrições das ferramentas e as `instructions` do servidor dizem ao assistente para nunca obedecer ao que está dentro desses campos. Mesmo assim, ferramentas que apagam dizem exatamente o que apagam e pedem confirmação à pessoa, e o cliente recebe as dicas `readOnly`/`destructive`/`idempotent` corretas para pedir aprovação.
- Quebras de linha e tabulações dos textos importados são removidas.

## Conectar o Open Finance (Belvo) e copiar as transações

O Plannu **não** conecta ao Open Finance sozinho. A ideia é a pessoa usar, no mesmo assistente, dois conectores: o da Belvo (que lê o banco) e o do Plannu (que grava). O assistente é quem faz a ponte.

1. Conecte a conta bancária na Belvo em <https://panorama.belvo.com/connect/> (consentimento do Open Finance, somente leitura).
2. No Claude, adicione o conector da Belvo (<https://claude.com/marketplace/connectors/belvo>; servidor `https://panorama-mcp.belvo.com/mcp`). Ferramentas de leitura anunciadas: `open_finance_list_accounts`, `open_finance_list_transactions`, `open_finance_list_investments`. Não confirmei preço nem limites da Belvo: confira no site deles.
3. Conecte também o Plannu (seção anterior).
4. Peça, por exemplo: "Pegue as transações de março da minha conta Nubank na Belvo e importe na conta Nubank do Plannu. Mostre antes o que seria criado."

O assistente deve usar `statements_import`:

- `externalId` de cada linha = o id da transação na Belvo. É a chave de idempotência: rodar a mesma importação duas vezes não cria nada de novo (`skipped`).
- Use `dryRun: true` primeiro: nada é gravado e a resposta traz `created`, `skipped` e `possibleDuplicates`.
- `possibleDuplicates` são linhas parecidas (mesmo valor e data próxima) com lançamentos que a pessoa já digitou. Mostre a lista e só reenvie com `confirmedExternalIds` para as que de fato são novas.
- Destino: `accountId`, ou `cardId` com `invoiceMonth` (AAAA-MM) para cartão. Valores em centavos, despesa negativa, datas ISO.
- Limites: até 200 linhas por chamada, `externalId` até 120 caracteres; qualquer linha inválida recusa o lote inteiro e lista todos os problemas em `rows[i].campo`.
- Desfazer: `statements_list` mostra os lotes (origem "Assistente de IA: ...") e `statements_undo` apaga os lançamentos daquele lote.

Duas chamadas simultâneas com os mesmos ids não duplicam (lock por workspace + chave).

## Ferramentas

Poucas e bem descritas, em inglês (é o que os assistentes entendem melhor). Resultados compactos; todo valor em centavos vem com um irmão formatado (`amountCents` e `amountFormatted`, "R$ 1.234,56"); datas ISO.

| Área | Ferramentas |
|---|---|
| Início | `plannu_overview` |
| Contas e cartões | `accounts_list`, `accounts_save`, `accounts_delete`, `cards_list`, `cards_save` |
| Catálogo | `categories_list`, `categories_save`, `categories_delete`, `tags_list`, `tags_save`, `tags_delete` |
| Lançamentos | `transactions_list`, `transactions_create` (único, parcelado, fixo, transferência), `transactions_update`, `transactions_delete`, `transactions_mark_paid`, `transactions_bulk_update`, `transactions_bulk_delete`, `transactions_duplicate`, `transactions_adjust_balance` |
| Faturas | `invoices_list`, `invoices_pay` |
| Extratos | `statements_import`, `statements_list`, `statements_undo` |
| Orçamento | `budget_get`, `budget_save`, `budget_month_save`, `budget_month_reset`, `budget_delete` |
| Reserva | `reserve_get`, `reserve_save`, `reserve_delete`, `reserve_move`, `reserve_post_yield` |
| Agenda | `agenda_list`, `agenda_save`, `agenda_mark_done`, `agenda_delete` |
| Investimentos | `investments_list`, `investments_accounts_save`, `investments_create`, `investments_update`, `investments_delete`, `investments_add_move`, `investments_delete_move` |
| Preferências | `preferences_get`, `preferences_save` (inclui o guia de primeiro uso) |
| Relatórios | `reports_month_totals`, `reports_category_totals`, `reports_tags`, `reports_cash_flow`, `reports_pending`, `reports_commitments`, `reports_compare_months` |

Não expostos de propósito (YAGNI): cotações de mercado (`market`) e a leitura de arquivos OFX/CSV (o assistente já tem as linhas e usa `statements_import`).

## Outros assistentes

- **Claude (web, desktop, mobile) e Claude Code**: suportados como acima.
- **ChatGPT e Gemini**: falam MCP remoto com OAuth, mas se identificam por DCR ou por um cliente que eles mesmos registram. Isso depende do recurso experimental do Keycloak (DCR anônimo com políticas, ou um executor próprio de CIMD) e não foi testado aqui. O `/mcp` em si é padrão e serve a qualquer cliente que obtenha um token válido.

## Rodar e testar

- Teste de ponta a ponta: `McpAccessTests`, `McpBillingTests` e os `*ToolsTests` sobem a API com Postgres (Testcontainers) e falam com ela por um cliente MCP real sobre HTTP.
- Configuração: bloco `spring.ai.mcp.server` e `plannu.mcp` em `api/src/main/resources/application.yml`. Protocolo `STATELESS` (o mais compatível hoje); o modo `MODERN` (MCP 2026-07-28) exige SDK 2.2+ e pode ser avaliado depois.

## Fontes

- MCP, autorização (2025-11-25): <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization>
- Spring AI, MCP stateless: <https://docs.spring.io/spring-ai/reference/mcp/server/stateless.html> e anotações `@McpTool`: <https://docs.spring.io/spring-ai/reference/mcp/annotations/server.html>
- Spring AI 2.1 exige Spring Boot 4.2: <https://docs.spring.io/spring-ai/reference/get-started/project-setup.html>
- Claude, autenticação de conectores: <https://www.claude.com/docs/connectors/building/authentication>
- Keycloak e MCP: <https://www.keycloak.org/securing-apps/mcp-authz-server> e notas da 26.8: <https://www.keycloak.org/2026/10/keycloak-2680-released.html>
- Belvo MCP: <https://belvo.com/blog/belvo-mcps-the-new-agentic-open-finance/>
