# Cobrança (Asaas)

Assinatura do Plannu cobrada pelo [Asaas](https://docs.asaas.com). Links e URLs conferidos na documentação do Asaas em 15/12/2026.

## O que está decidido

| Item | Valor |
| --- | --- |
| Plano | Um só, "Plannu" |
| Teste grátis | 7 dias a partir do cadastro, sem cartão |
| Mensal | R$ 26,00/mês |
| Anual | R$ 238,80/ano (R$ 19,90/mês, economia de 23%) |
| Pagamento | Pix, boleto ou cartão, escolhidos pelo cliente na fatura do Asaas |

Os valores ficam em `src/features/billing/pricing.ts` (centavos). Mudar preço é mudar esse arquivo. Assinaturas que já existem no Asaas mantêm o valor antigo até serem atualizadas lá.

## Como funciona

- **Cadastro**: a conta nasce com `subscriptions.status = 'trialing'` e `trial_ends_at` (módulo de contas).
- **Assinar** (`/assinatura`): na primeira vez, o app pede o CPF, valida e cria (ou reaproveita, pelo `externalReference` = id do usuário) o cliente no Asaas. Depois cria a assinatura com `billingType: UNDEFINED`, e o usuário vai para o `invoiceUrl` da primeira cobrança, onde escolhe Pix, boleto ou cartão. O CPF não é gravado no app: só o `asaas_customer_id`.
- **Primeiro vencimento**: no fim do teste, para quem assina durante o teste, ou no fim do período pago, para quem volta depois de cancelar. Nos outros casos, vence no dia. Assim ninguém perde dias.
- **Anual**: é uma assinatura `cycle: YEARLY` de R$ 238,80, não uma cobrança avulsa. Mensal e anual seguem o mesmo fluxo (webhook, cancelamento, histórico), e o Asaas renova o anual sozinho. Para o anual sem renovação, bastaria cancelar depois do pagamento.
- **Período pago**: ao confirmar um pagamento, `current_period_end` = vencimento da cobrança + 1 mês (ou + 12 meses). Isso acompanha o ciclo do Asaas, mesmo quando o cliente paga antes ou depois do vencimento.
- **Cancelar**: remove a assinatura no Asaas (sem novas cobranças, e as pendentes são apagadas). O acesso continua até o fim do período pago (ou do teste).
- **Reembolso em 7 dias**: feito pelo painel do Asaas (Cobranças > a cobrança > Estornar). O webhook `PAYMENT_REFUNDED` encerra o acesso pago no dia. **Remova também a assinatura** no painel (ou o usuário cancela em `/assinatura`), senão o Asaas gera a próxima cobrança.

### Acesso (`src/server/billing/access.ts`)

| Status | Acesso |
| --- | --- |
| `trialing` | completo até `trial_ends_at`, depois somente leitura |
| `active`, `comp` | completo |
| `past_due` | completo por 3 dias depois do vencimento não pago, depois somente leitura |
| `canceled` | completo até o fim do período pago ou do teste (o que vier depois), depois somente leitura |
| `expired` | somente leitura |

`requireWritable()` lança `SubscriptionRequired` ("Sua assinatura venceu. Assine para continuar editando.") quando o acesso é somente leitura. `abandonedTrials(store)` lista quem terminou o teste há mais de 30 dias sem nunca pagar. A função só lista; a exclusão fica para um job futuro.

### Webhook (`/api/billing/webhook`)

| Evento | Efeito |
| --- | --- |
| `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED` | `active`, plano pelo valor e `current_period_end` estendido (nunca recua) |
| `PAYMENT_OVERDUE` | `past_due`, a não ser que a cobrança seja de um período já pago (evento atrasado) ou que a assinatura esteja cancelada |
| `PAYMENT_REFUNDED` | `canceled`, `current_period_end` = hoje (o que restar do teste continua valendo) |
| `PAYMENT_DELETED` | `canceled`, exceto em assinatura `active` (o pago continua valendo; a remoção da assinatura chega por `SUBSCRIPTION_DELETED`) |
| `SUBSCRIPTION_DELETED`, `SUBSCRIPTION_INACTIVATED` | `canceled` |

- O header `asaas-access-token` é comparado em tempo constante com `ASAAS_WEBHOOK_TOKEN`. Token errado ou ausente recebe 401.
- Idempotência: o `id` do evento é a chave de `billing_events`, e uma reentrega recebe 200 sem efeito. Se aplicar o evento falhar, o registro é apagado e a resposta é 500, para o Asaas reenviar.
- O evento é casado pela assinatura atual do usuário (`asaas_subscription_id`). Eventos de uma assinatura substituída ou de cobranças avulsas são registrados e ignorados. Usuários `comp` nunca mudam.
- O payload gravado não leva dados de cartão nem CPF/CNPJ.
- Responde depois de uma escrita no banco de controle, sem chamar o Asaas, então a resposta é rápida.
- A rota precisa ser **pública no proxy** (o Asaas não tem sessão).

## Variáveis de ambiente

```
ASAAS_ENV=sandbox              # ou production
ASAAS_API_KEY=                 # chave do mesmo ambiente
ASAAS_WEBHOOK_TOKEN=           # o "Auth Token" do webhook
```

Sem `ASAAS_API_KEY`, "Assinar" responde "Pagamentos indisponíveis no momento." e o histórico aparece como indisponível. Sem `ASAAS_WEBHOOK_TOKEN`, todo webhook recebe 401.

## 1. Contas: sandbox e produção

1. **Sandbox**: crie em <https://sandbox.asaas.com/onboarding/createAccount>. É uma conta separada da de produção, com dados fictícios, e nada movimenta dinheiro. Em Minha conta > Configurações > Sandbox ficam os recursos opcionais de teste.
2. **Produção**: crie a conta em <https://www.asaas.com> com os dados da empresa e envie os documentos pedidos. A aprovação comercial precisa sair antes de cobrar.
3. Em produção, preencha **Minha conta > Informações** (site, telefone, endereço). O Asaas mostra esses dados na fatura.

As chaves, os webhooks e os clientes de cada ambiente são independentes. Uma chave de sandbox recebe 401 em produção, e o contrário também.

## 2. Chave de API

1. No ambiente desejado, abra **Integrações > Chaves de API** (em produção: <https://www.asaas.com/customerApiAccessToken/index>).
2. Gere a chave. **Ela aparece uma única vez**: copie direto para `ASAAS_API_KEY` (Vercel > Settings > Environment Variables, ou `.env.local` em desenvolvimento).
3. Se puder, defina uma expiração e restrinja os IPs. Cada conta aceita até 10 chaves.
4. Permissões usadas pelo app: `CUSTOMER:READ/WRITE`, `SUBSCRIPTION:READ/WRITE` e `PAYMENT:READ`.

O cliente manda `access_token`, `User-Agent: Plannu/1.0` (obrigatório para contas criadas depois de 13/06/2024) e corta toda chamada em 10 s.

## 3. Webhook

Em **Menu do usuário > Integrações > Webhooks > Criar Webhook** (um em cada ambiente):

| Campo | Valor |
| --- | --- |
| Nome | Plannu |
| URL | `https://<domínio>/api/billing/webhook` |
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
- Assinaturas: `SUBSCRIPTION_DELETED`, `SUBSCRIPTION_INACTIVATED`

Outros eventos podem ficar ligados: eles são gravados em `billing_events` e ignorados. Depois de 15 falhas seguidas, o Asaas pausa a fila. Nesse caso, corrija o problema e reative em Webhooks > Fila. Os logs de cada entrega ficam na mesma tela.

## 4. Testar localmente com um túnel

O Asaas precisa de uma URL pública. Com o app rodando (`npm run dev`, porta 5175):

```sh
cloudflared tunnel --url http://localhost:5175
```

1. Copie a URL `https://<algo>.trycloudflare.com` que aparece.
2. No webhook do **sandbox**, coloque `https://<algo>.trycloudflare.com/api/billing/webhook` e o Auth Token.
3. Em `.env.local`: `ASAAS_ENV=sandbox`, a chave do sandbox e o mesmo `ASAAS_WEBHOOK_TOKEN`. Reinicie o `npm run dev`.
4. A URL do túnel rápido muda a cada execução, então atualize o webhook sempre que reiniciar o túnel. Com um túnel nomeado do cloudflared, a URL fica fixa.

Teste rápido do endpoint (deve responder 401 sem o token e 200 com ele):

```sh
curl -i -X POST https://<algo>.trycloudflare.com/api/billing/webhook \
  -H "content-type: application/json" -H "asaas-access-token: $ASAAS_WEBHOOK_TOKEN" \
  -d '{"id":"evt_teste_1","event":"PAYMENT_CREATED","payment":{"id":"pay_x"}}'
```

## 5. Simular pagamentos no sandbox

1. Entre no app, abra **/assinatura > Assinar**, escolha o plano e informe um CPF de teste válido (por exemplo, um gerado por um gerador de CPF). Você vai para a fatura do sandbox.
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
6. **Cancelar**: "Cancelar assinatura" em /assinatura → `SUBSCRIPTION_DELETED` (e `PAYMENT_DELETED` das pendentes).
7. **Próximos ciclos**: a geração de carnê da assinatura (`GET /v3/subscriptions/<sub_id>/paymentBook`) antecipa as cobranças futuras no sandbox.

Confira o resultado na tabela `subscriptions` do banco de controle e em `billing_events`, além da própria tela /assinatura.

## 6. Nota fiscal (NFS-e)

A API do Asaas emite NFS-e e permite **emissão automática por assinatura** (`POST /v3/subscriptions/{id}/invoiceSettings`, com `effectiveDatePeriod: ON_PAYMENT_CONFIRMATION`). Para isso, a conta precisa primeiro:

1. ter as **informações fiscais** preenchidas (Minha conta > Informações fiscais, ou `GET /v3/fiscalInfo/municipalOptions` + `POST /v3/fiscalInfo`): inscrição municipal, regime tributário, autenticação na prefeitura (certificado ou usuário e senha);
2. ter o **serviço municipal** definido (`GET /v3/fiscalInfo/services` → `municipalServiceId`, ou o código obtido na prefeitura) e as alíquotas (`taxes`: ISS, e PIS/COFINS conforme o regime, incluindo as regras da NT-007 para o Regime Normal no Portal Nacional).

Esses dados dependem do CNPJ e do município da empresa, então **a emissão ainda não está ligada no código**. Quando estiverem definidos, há dois caminhos:

- **Painel** (sem código): Notas fiscais > Configurações > emissão automática para as cobranças de assinaturas;
- **API**: depois de criar a assinatura em `startCheckout`, chamar `POST /subscriptions/{id}/invoiceSettings` com o serviço e os impostos, e ouvir `INVOICE_AUTHORIZED` / `INVOICE_ERROR` no webhook.

## Arquivos

| Arquivo | Papel |
| --- | --- |
| `src/features/billing/pricing.ts` | planos, preços, dias de teste, carência |
| `src/server/billing/asaas.ts` | cliente REST v3 (timeout, erros tipados, CPF mascarado) |
| `src/server/billing/store.ts` | `BillingStore` sobre o banco de controle |
| `src/server/billing/access.ts` | `accessOf`, `requireWritable`, `abandonedTrials` |
| `src/server/billing/webhook.ts` | token, idempotência e transições |
| `src/server/billing/service.ts` | resumo, assinar, cancelar, histórico |
| `src/server/billing/runtime.ts` | liga o módulo ao banco de controle e à sessão |
| `src/server/billing/actions.ts` | server actions de /assinatura |
| `src/app/api/billing/webhook/route.ts` | endpoint do webhook |
| `src/app/precos`, `src/app/assinatura` | páginas |
| `src/features/billing/TrialBanner.tsx` | aviso do teste e do modo somente leitura |
