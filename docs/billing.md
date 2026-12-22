# Cobrança (Asaas)

Assinatura do Plannu cobrada pelo [Asaas](https://docs.asaas.com). Links e URLs conferidos na documentação do Asaas em 15/12/2026.

**Quem faz o quê.** A cobrança mora na **API** (`api/`, módulo `billing`): ela fala com o Asaas, **recebe o webhook** (`POST /billing/webhook`, na porta da API, não no app web) e bloqueia a escrita de quem não paga. O app web só mostra: lê `GET /billing`, `GET /billing/payments` e chama `POST /billing/subscribe` e `/billing/cancel` com o token do usuário. O web não guarda assinatura, não tem webhook nem chave do Asaas; as variáveis `ASAAS_*` são da API.

Preço, status, bloqueio, webhook e configuração estão na seção "Cobrança na API" mais abaixo. O que vem antes dela (contas, chave, webhook no painel do Asaas, túnel, sandbox, nota fiscal) é o passo a passo do Asaas.

Ao configurar o webhook, a URL é a da **API**. Marque também os eventos de contestação e estorno listados em "Regras que diferem do web" (F34).

## 1. Contas: sandbox e produção

1. **Sandbox**: crie em <https://sandbox.asaas.com/onboarding/createAccount>. É uma conta separada da de produção, com dados fictícios, e nada movimenta dinheiro. Em Minha conta > Configurações > Sandbox ficam os recursos opcionais de teste.
2. **Produção**: crie a conta em <https://www.asaas.com> com os dados da empresa e envie os documentos pedidos. A aprovação comercial precisa sair antes de cobrar.
3. Em produção, preencha **Minha conta > Informações** (site, telefone, endereço). O Asaas mostra esses dados na fatura.

As chaves, os webhooks e os clientes de cada ambiente são independentes. Uma chave de sandbox recebe 401 em produção, e o contrário também.

## 2. Chave de API

1. No ambiente desejado, abra **Integrações > Chaves de API** (em produção: <https://www.asaas.com/customerApiAccessToken/index>).
2. Gere a chave. **Ela aparece uma única vez**: copie direto para `ASAAS_API_KEY` (variável de ambiente da API; em desenvolvimento, `infra/.env`).
3. Se puder, defina uma expiração e restrinja os IPs. Cada conta aceita até 10 chaves.
4. Permissões usadas pelo app: `CUSTOMER:READ/WRITE`, `SUBSCRIPTION:READ/WRITE` e `PAYMENT:READ`.

O cliente manda `access_token`, `User-Agent: Plannu/1.0` (obrigatório para contas criadas depois de 13/06/2024) e corta toda chamada em 10 s.

## 3. Webhook

Em **Menu do usuário > Integrações > Webhooks > Criar Webhook** (um em cada ambiente):

| Campo | Valor |
| --- | --- |
| Nome | Plannu |
| URL | `https://<domínio da API>/billing/webhook` (a API recebe o webhook, não o app web) |
| E-mail | e-mail que recebe os alertas de falha |
| Versão da API | v3 |
| Auth Token | o mesmo valor de `ASAAS_WEBHOOK_TOKEN` |
| Ativo | sim |
| Fila interrompida | não |
| Tipo de envio | Sequencial |

Para gerar o token (entre 32 e 255 caracteres, sem espaços e sem ser uma chave de API):

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

**Eventos a marcar:**

- Cobranças: `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, `PAYMENT_DELETED`
- Estornos e contestações (tiram o acesso pago no dia): `PAYMENT_REFUND_IN_PROGRESS`, `PAYMENT_CHARGEBACK_REQUESTED`, `PAYMENT_CHARGEBACK_DISPUTE`, `PAYMENT_AWAITING_CHARGEBACK_REVERSAL`, `PAYMENT_RECEIVED_IN_CASH_UNDONE`
- Assinaturas: `SUBSCRIPTION_DELETED`, `SUBSCRIPTION_INACTIVATED`

Outros eventos podem ficar ligados: eles são gravados em `billing_events` e ignorados. Depois de 15 falhas seguidas, o Asaas pausa a fila. Nesse caso, corrija o problema e reative em Webhooks > Fila. Os logs de cada entrega ficam na mesma tela.

## 4. Testar localmente com um túnel

O Asaas precisa de uma URL pública. Com a API rodando (porta 8080):

```sh
cloudflared tunnel --url http://localhost:8080
```

1. Copie a URL `https://<algo>.trycloudflare.com` que aparece.
2. No webhook do **sandbox**, coloque `https://<algo>.trycloudflare.com/billing/webhook` e o Auth Token.
3. Em `infra/.env`: `ASAAS_ENV=sandbox`, a chave do sandbox e o mesmo `ASAAS_WEBHOOK_TOKEN` (com pelo menos 32 caracteres). Reinicie a API.
4. A URL do túnel rápido muda a cada execução, então atualize o webhook sempre que reiniciar o túnel. Com um túnel nomeado do cloudflared, a URL fica fixa.

Teste rápido do endpoint (deve responder 401 sem o token e 200 com ele):

```sh
curl -i -X POST https://<algo>.trycloudflare.com/billing/webhook \
  -H "content-type: application/json" -H "asaas-access-token: $ASAAS_WEBHOOK_TOKEN" \
  -d '{"id":"evt_teste_1","event":"PAYMENT_CREATED","payment":{"id":"pay_x"}}'
```

## 5. Simular pagamentos no sandbox

1. Entre no app, abra **Configurações > Assinatura > Assinar** (conta sem assinatura vê só a página de assinar), escolha o plano e informe um CPF de teste válido (por exemplo, um gerado por um gerador de CPF). Você vai para a fatura do sandbox.
2. **Cartão**: na fatura, pague com um cartão de teste, que aprova na hora:
   - Visa `4539 6560 4839 2220` · Mastercard `5263 8372 5327 8275`, qualquer validade futura e CVV.
   O Asaas envia `PAYMENT_CONFIRMED`.
3. **Pix ou boleto**: abra a cobrança no painel do sandbox (Cobranças) e use **Confirmar pagamento**, ou chame a API do sandbox:
   ```sh
   curl -X POST https://api-sandbox.asaas.com/v3/sandbox/payment/<pay_id>/confirm -H "access_token: $ASAAS_API_KEY" -H "User-Agent: Plannu/1.0"
   ```
   O Asaas envia `PAYMENT_RECEIVED` (ou `PAYMENT_CONFIRMED`).
4. **Vencida**: `POST /v3/sandbox/payment/<pay_id>/overdue` força o vencimento → `PAYMENT_OVERDUE` → "Pagamento pendente". Três dias depois do vencimento, o modo fica somente leitura.
5. **Estorno**: estorne a cobrança no painel → `PAYMENT_REFUNDED`. Para boleto ou Pix, confirme o estorno com `POST /v3/sandbox/payment/<pay_id>/refund/confirm`; veja "Confirmar o estorno" em Ações em sandbox na documentação.
6. **Cancelar**: "Cancelar assinatura" em /assinatura abre `/assinatura/cancelar` (motivo opcional, depois a confirmação) → `SUBSCRIPTION_DELETED` (e `PAYMENT_DELETED` das pendentes).
7. **Próximos ciclos**: a geração de carnê da assinatura (`GET /v3/subscriptions/<sub_id>/paymentBook`) antecipa as cobranças futuras no sandbox.

Confira o resultado na tabela `subscriptions` do Postgres da API e em `billing_events`, além da própria tela em Configurações > Assinatura. Sem webhook (local), a tela de sucesso descobre o pagamento perguntando ao Asaas.

## 6. Nota fiscal (NFS-e)

A API do Asaas emite NFS-e e permite **emissão automática por assinatura** (`POST /v3/subscriptions/{id}/invoiceSettings`, com `effectiveDatePeriod: ON_PAYMENT_CONFIRMATION`). Para isso, a conta precisa primeiro:

1. ter as **informações fiscais** preenchidas (Minha conta > Informações fiscais, ou `GET /v3/fiscalInfo/municipalOptions` + `POST /v3/fiscalInfo`): inscrição municipal, regime tributário, autenticação na prefeitura (certificado ou usuário e senha);
2. ter o **serviço municipal** definido (`GET /v3/fiscalInfo/services` → `municipalServiceId`, ou o código obtido na prefeitura) e as alíquotas (`taxes`: ISS, e PIS/COFINS conforme o regime, incluindo as regras da NT-007 para o Regime Normal no Portal Nacional).

Esses dados dependem do CNPJ e do município da empresa, então **a emissão ainda não está ligada no código**. Quando estiverem definidos, há dois caminhos:

- **Painel** (sem código): Notas fiscais > Configurações > emissão automática para as cobranças de assinaturas;
- **API**: depois de criar a assinatura em `POST /billing/subscribe` (módulo `billing` da API), chamar `POST /subscriptions/{id}/invoiceSettings` com o serviço e os impostos, e ouvir `INVOICE_AUTHORIZED` / `INVOICE_ERROR` no webhook.

## Arquivos

| Arquivo | Papel |
| --- | --- |
| `web/src/server/api/billing.ts` | adaptador: `GET /billing`, pagamentos, assinar, cancelar (`null` quando o servidor não cobra) |
| `web/src/server/api/billing-actions.ts` | server actions de assinar e cancelar |
| `web/src/features/billing/pricing.ts` | planos e preços mostrados nas telas (centavos) |
| `web/src/features/billing/SubscriptionView.tsx` | aba Assinatura de Configurações |
| `web/src/features/billing/SubscribeFocus.tsx` | página da conta que nunca pagou, sem o menu do app |
| `web/src/features/billing/SubscriptionBanner.tsx` | aviso do modo somente leitura |
| `web/src/features/billing/ResultScreen.tsx` | tela isolada (sem menu) de pagamento confirmado, em confirmação e recusado |
| `web/src/features/billing/CancelView.tsx` | `/assinatura/cancelar`: motivo, o que acontece e quando, confirmação |
| `web/src/features/billing/gate.ts` | caminhos que a conta sem assinatura pode abrir |
| `api/src/main/java/com/yelvo/plannu/billing` | regras, cliente do Asaas, webhook e bloqueio |

## Cobrança na API (Spring)

A cobrança e o bloqueio passaram a morar na API (`api/`, módulo `billing`). O `web/` só exibe e chama a API (o web não tem banco de dados próprio). As regras abaixo são as da cobrança.

### Decisões do dono (22/12/2026)

- Dois planos: **mensal, R$ 19,90** (`plannu.billing.monthly-price-cents`, 1990) e **anual, R$ 199,00** (`plannu.billing.yearly-price-cents`, 19900; 17% menos que 12 meses). Com o preço do anual em 0 ele deixa de ser oferecido e `POST /billing/subscribe` responde 400 para ele.
- **Sem teste grátis** (a demo ao vivo o substitui): a conta nasce sem assinatura, status `NONE`, só leitura e exportação, e escreve depois de pagar. `COMP` e servidor próprio seguem como eram; quem já pagou e deixou vencer continua só lendo. A migração `V10__no_trial.sql` troca `TRIALING` por `NONE` (menos cortesias, que já são `COMP`), remove `trial_ends_at` e guarda `charge_cents` (o valor pedido ao Asaas).
- Quem hospeda o próprio servidor não paga nada: `plannu.billing.enabled=false` desliga cobrança e bloqueio, e `GET /billing` responde `enabled: false`.

### Endpoints

| Endpoint | O que faz |
| --- | --- |
| `GET /billing` | `{enabled, status, access, plan, periodEndsOn, nextCharge{date,cents}, hasCustomer, canCancel, awaitingPayment, plans[]}`. Status: `NONE`, `ACTIVE`, `PAST_DUE`, `CANCELED`, `EXPIRED`, `COMP`. Com `awaitingPayment` a API pergunta ao Asaas se a cobrança foi paga (no máximo a cada `status-check-interval`, 5 s, por conta), então a tela de sucesso funciona mesmo com webhook atrasado ou sem webhook (local). |
| `POST /billing/subscribe` | `{plan, method, holder{name,cpf,phone?,postalCode?,addressNumber?}, card?{holderName,number,expiryMonth,expiryYear,cvv}}`; paga sem sair do Plannu e responde o corpo do `GET /billing`: Pix traz `pendingPayment.pix{qrCodePng,copyPaste,expiresAt}`, boleto traz `pendingPayment.boleto{digitableLine,pdfUrl}`, cartão aprovado já vem `ACTIVE`, em análise vem `IN_ANALYSIS`. 422 `card_refused` (motivo em português), 409 `already_subscribed`, 429 `too_many_attempts` |
| `POST /billing/payment-method` | `{method, holder?, card?}`: troca Pix/boleto/cartão ou o cartão, a partir da próxima cobrança; antes do primeiro pagamento troca a cobrança pendente |
| `POST /billing/plan` | `{plan}`: vale a partir do próximo período (`nextPlan`); pedir o plano atual desfaz a troca |
| `POST /billing/cancel` | cancela no Asaas; o período pago continua valendo e nada é apagado. Corpo opcional `{reason?, comment?}` (veja "Cancelar e o motivo") |
| `GET /billing/payments` | histórico no Asaas (`available: false` se o Asaas não responde) |
| `POST /billing/webhook` | **público**, só com o header `asaas-access-token`; sem token configurado, 401 |

A assinatura é uma por conta e fica no workspace pessoal, qualquer que seja o `X-Workspace-Id`. A linha nasce (`NONE`) quando o usuário é provisionado.

### Bloqueio (um ponto só)

`WriteAccessInterceptor` roda depois do interceptor de identidade. Toda requisição que **não** seja GET, HEAD, OPTIONS ou TRACE precisa de acesso completo; sem ele, responde **402 problem+json** com `code: subscription_required` e "Sua assinatura venceu. Assine para continuar editando.". Um endpoint novo nasce protegido. A lista de exceções é `WritePolicy.ALLOWED`, e identifica o mapeamento (não o texto da URL):

- `POST /billing/subscribe`, `POST /billing/payment-method`, `POST /billing/plan`, `POST /billing/cancel`, `POST /billing/webhook`: o caminho de volta ao acesso completo;
- `POST /imports/statements/preview` e `POST /investments/imports/b3/preview`: só leem o arquivo e não salvam nada (o web também permitia).

Leituras e exportação sempre funcionam. Preferências **não** estão na lista (o web também bloqueia). `WriteGuardTests` percorre todos os endpoints de escrita mapeados e falha se algum não for bloqueado nem estiver na lista. Custo: nada por leitura; por escrita, uma leitura indexada da assinatura a cada `plannu.billing.access-cache-ttl` (30 s), e o cache é limpo na hora por webhook, assinatura e cancelamento. Com várias instâncias, uma mudança feita por outra instância demora até o TTL.

### Regras que diferem do web (falhas do relatório de segurança de 15/12/2026)

- **F7**: a API guarda todos os ids de assinatura do Asaas que a conta já teve (`subscription_asaas_ids`). Reembolso e chargeback de uma assinatura substituída ou cancelada ainda tiram o acesso pago. Outros eventos de uma assinatura que não é a atual são ignorados.
- **F14**: cancelar solta a assinatura da conta; um pagamento atrasado de uma assinatura antiga só estende o período pago, nunca volta a conta para `ACTIVE`. E `ACTIVE` só vale até o fim do período pago mais 3 dias: sem renovação, vira somente leitura.
- **F34**: `PAYMENT_CHARGEBACK_REQUESTED`, `PAYMENT_CHARGEBACK_DISPUTE`, `PAYMENT_AWAITING_CHARGEBACK_REVERSAL`, `PAYMENT_REFUND_IN_PROGRESS` e `PAYMENT_RECEIVED_IN_CASH_UNDONE` encerram o acesso pago no dia. **Marque esses eventos no webhook do Asaas** (além dos listados na seção 3).
- **Reembolso do período certo**: um reembolso ou chargeback só tira o acesso quando é o pagamento que define o período em vigor (vencimento + meses do plano >= fim do período pago). O estorno de um mês antigo, ou de uma assinatura antiga, não apaga o que um pagamento posterior pagou. Sem data de vencimento no evento, continua conservador (tira o acesso).
- O webhook confere o cliente e, no pagamento da assinatura atual, o valor com o que foi pedido ao Asaas; divergência é ignorada (e registrada no log sem dados pessoais). Evento de assinatura que não é nossa guarda só id e tipo. O corpo é limitado a 64 KB (413) e o token deve ter pelo menos 32 caracteres (a API não sobe com um menor).
- O evento e o seu efeito são gravados na mesma transação: se aplicar falha, nada fica gravado e a reentrega é tratada de novo.

### Configuração da API

| Propriedade | Variável | Padrão |
| --- | --- | --- |
| `plannu.billing.enabled` | `PLANNU_BILLING_ENABLED` | `true` |
| `plannu.billing.monthly-price-cents` | `PLANNU_BILLING_MONTHLY_PRICE_CENTS` | `1990` |
| `plannu.billing.comp-emails` | `PLANNU_BILLING_COMP_EMAILS` | vazio |
| `plannu.billing.yearly-price-cents` | `PLANNU_BILLING_YEARLY_PRICE_CENTS` | `19900` |
| `plannu.billing.status-check-interval` | | `5s` |
| `plannu.billing.access-cache-ttl` | | `30s` |
| `plannu.billing.asaas.env` | `ASAAS_ENV` | `sandbox` (`production` troca o host) |
| `plannu.billing.asaas.base-url` | `ASAAS_BASE_URL` | vazio (sobrescreve o host) |
| `plannu.billing.asaas.api-key` | `ASAAS_API_KEY` | vazio: "Pagamentos indisponíveis no momento." |
| `plannu.billing.asaas.webhook-token` | `ASAAS_WEBHOOK_TOKEN` | vazio: todo webhook recebe 401 |
| `plannu.billing.asaas.timeout` | | `10s` |

Em desenvolvimento a API lê `infra/.env`. Os testes nunca chamam o Asaas (a API usa um cliente falso).

### Cortesia (acesso gratuito)

A cortesia é calculada a cada verificação, nunca gravada como status: acabar o motivo acaba a cortesia, e a assinatura que a pessoa pagou continua intacta (volta a valer quando a cortesia termina). `GET /billing` responde `status: COMP`, `access: FULL`, `courtesy` (`OWNER`, `GRANTED` ou `CONFIGURATION`) e `courtesyEndsOn` (data do último dia, se houver). Com `courtesy` preenchido a tela esconde tudo sobre assinar. Três origens, nesta ordem:

1. **Dono** (`OWNER`): token com o papel `plannu-admin` emitido para o `plannu-web`. Token do app, do MCP ou da demo nunca é dono.
2. **Liberado no painel** (`GRANTED`): `/admin/grants` (ver `admin.md`). Vale para um e-mail que ainda não tem conta.
3. **Configuração** (`CONFIGURATION`): `PLANNU_BILLING_COMP_EMAILS=ana@exemplo.com,beto@exemplo.com`, só para começar. Tirar o e-mail da lista tira a cortesia (até 30 s de cache).

Só vale o e-mail **verificado** do token (`email_verified: true`), em minúsculas e sem espaços nas pontas. Pontos do Gmail e `+tag` não são unidos: `a.b@gmail.com` e `ab@gmail.com` são pessoas diferentes. Um `COMP` gravado no banco (legado) é convertido pela V12 em liberação no painel.

### Pagamento dentro do Plannu (V13)

- **Sandbox apenas** até o dono decidir sobre o risco de PCI: os dados do cartão passam pelo nosso servidor (memória, TLS) a caminho do Asaas.
- **Cartão**: número, validade e CVV só existem na memória da requisição e vão ao Asaas por TLS. Nada é gravado, logado nem entra em mensagem de erro, exceção ou `toString` (os DTOs e os records do gateway imprimem `***`; `AsaasException` mascara sequências de 13 a 19 dígitos). Guardamos só bandeira e últimos 4 dígitos (`subscriptions.card_brand`, `card_last4`), e **nenhum token**: o Asaas continua cobrando a assinatura sozinho. O IP enviado ao Asaas (`remoteIp`) é o do comprador (`getRemoteAddr()`); atrás de proxy, configure `server.forward-headers-strategy` para a API enxergar o IP real. Limite de 5 tentativas de cartão por conta em 15 minutos (429), em memória por instância.
- **Uma cobrança só**: um lock por conta (64 locks, nesta instância) serializa duplo clique. Repetir o mesmo plano e método devolve a cobrança aberta (o Pix/boleto é guardado por 10 min em memória e o `GET /billing` mostra a mesma). Trocar plano ou método antes de pagar remove a assinatura antiga no Asaas **antes** de criar a nova, então nunca há duas vivas; se a nova falha, a conta fica sem assinatura apontada.
- **Pagou, abriu**: o acesso só abre quando o Asaas confirma (webhook ou a consulta de status, que no `subscribe` roda na hora). Conta paga é consultada no máximo uma vez por minuto para mostrar a próxima cobrança de Pix/boleto antes do vencimento (`pendingPayment`).
- **Troca de plano**: `PUT /subscriptions/{id}` com valor e ciclo (sem `updatePendingPayments`): a cobrança já gerada mantém o preço antigo, por isso o webhook aceita o valor antigo (`previous_charge_cents`) até a primeira cobrança do plano novo ser paga.
- **Validade do código Pix**: `pendingPayment.pix.expiresAt` é a data que o Asaas devolve (`expirationDate`), nunca uma data nossa. Numa cobrança com vencimento, o sandbox devolveu 23:59 do mesmo dia **um ano depois do vencimento** (testado em 22/12/2026). Um código vencido é pedido de novo ao Asaas no próximo `GET /billing`; se ele não tiver outro, "Gerar Pix" troca a cobrança.
- **Teste real no sandbox** (opt-in, pulado por padrão): `./mvnw -Dtest=AsaasSandboxIT -Dplannu.asaas.sandbox=true test` dentro de `api/`; a chave vem da configuração da API (`ASAAS_API_KEY` ou `infra/.env`) e nunca é impressa. Cria pessoa fictícia, paga Pix, boleto e cartão (4444 4444 4444 4444; recusados 5184019740373151 e 4916561358240741) confirmando com `POST /v3/sandbox/payment/{id}/confirm`, e remove as assinaturas no fim.

### Cancelar e o motivo (V15)

- Cancelar **não apaga nada**: as cobranças param, tudo continua funcionando até o último dia do período pago e depois a conta fica só para leitura e exportação. Só a exclusão da conta apaga dados, 7 dias depois do pedido (ver `account-deletion.md`).
- Não existe "desfazer o cancelamento": a assinatura é removida no Asaas. Quem assina de novo antes do fim do período pago não paga duas vezes, porque a primeira cobrança nova vence no fim desse período.
- O motivo (`TOO_EXPENSIVE`, `MISSING_SOMETHING`, `NOT_USING`, `DID_NOT_LIKE`, `SELF_HOSTING`, `OTHER`) e o comentário (até 500 caracteres) são opcionais, gravados em `cancellation_feedback` só depois que o cancelamento deu certo, e uma falha ao gravar não desfaz o cancelamento. O comentário nunca vai para o log.
- A tabela pertence ao workspace pessoal (RLS), entra em "Exportar meus dados" e some com a conta. O painel lê por `admin_cancellation_feedback`: dia, plano, motivo e comentário, **sem dizer de quem é** (`GET /admin/subscriptions/cancellations`, os 50 mais recentes).

### Ciclo de vida da assinatura e o que está vivo no Asaas (revisão de segurança)

- **O que existe no Asaas é decidido pelo id guardado, nunca pelo status.** Assinar, cancelar, assinar de novo (ou ter um reembolso/chargeback e assinar de novo) remove a anterior pelo id antes de criar a nova; `canCancel`, `pendingPayment` e o botão de cancelar aparecem sempre que há um id, inclusive em `CANCELED`. O id só é solto depois que o Asaas confirma a remoção (404 conta como removido).
- **Excluir a conta** remove a assinatura guardada e tudo o que o Asaas listar com a referência da conta (`externalReference` = id do usuário); se o Asaas não confirma, a exclusão responde 503 e nada muda.
- **Resposta perdida** (timeout ou queda de rede ao criar): antes de criar, a API lista no Asaas o que existe com a referência da conta; uma assinatura igual à pedida (valor, ciclo, tipo e, no cartão, os mesmos 4 últimos dígitos) é adotada em vez de repetida, as outras são removidas. Se não for possível confirmar, `503 payment_unconfirmed` e nada é criado de novo. Um webhook de assinatura que não conhecemos mas que traz a referência da conta (e a conta ainda não tem outra) é anexado à conta (`billing_workspace_of_user`, V14).
- **Timeout**: 60 s nas chamadas que levam cartão (`plannu.billing.asaas.card-timeout`; o Asaas pede no mínimo 60 s, valores menores são elevados). Nenhuma transação e nenhum lock ficam presos durante a chamada: um segundo pedido da mesma conta enquanto o primeiro está no Asaas recebe `409 payment_in_progress` (guarda por instância).
- **Limites de tentativas** (15 min, `plannu.billing.limits.*`): cartão 5 por conta, 20 por endereço do comprador e 300 no total; Pix e boleto 10 por conta. Acima: `429 too_many_attempts`.
- **Endereço do comprador**: o BFF (`web/src/server/api-client.ts`) manda `X-Plannu-Client-IP` com o endereço que o proxy confiável viu, junto de `X-Plannu-Bff-Proof` com o segredo `PLANNU_BFF_SECRET` (o mesmo valor nos dois lados; o da API é `plannu.security.bff-secret`). A API só acredita quando o token foi emitido para `plannu-web` **e** o segredo confere (comparação em tempo constante). Um navegador com o próprio token tem o `azp` certo mas não tem o segredo, então não consegue forjar. Sem segredo configurado, vale sempre o endereço da conexão. No web, `PLANNU_TRUSTED_PROXY_HOPS` (padrão 1) diz quantos proxies nossos acrescentam o endereço ao `x-forwarded-for`: usa-se a entrada contada da direita, nunca a primeira.
- **Webhook**: a rota é reconhecida pelo caminho decodificado (`/billing/%77ebhook` é a mesma rota); o token é conferido antes de ler o corpo; no máximo 64 KB são lidos, mesmo sem `Content-Length` (chunked). O `infra/proxy` hoje só fica na frente do Keycloak; quando a API for exposta por um proxy, limite o corpo de `/billing/webhook` lá também (`client_max_body_size 64k`).
- O `web/next.config.ts` desliga o log de chamadas de server functions (`logging.serverFunctions: false`), para um cartão digitado nunca aparecer no terminal do desenvolvimento.
