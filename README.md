<p align="center">
  <img src="web/public/brand/plannu-logo-light.svg#gh-light-mode-only" alt="Plannu" height="64">
  <img src="web/public/brand/plannu-logo.svg#gh-dark-mode-only" alt="Plannu" height="64">
</p>

<h3 align="center">O dinheiro é seu. O código também.</h3>

<p align="center">
  Finanças pessoais de código aberto: contas, cartões, orçamento, reserva e investimentos num só lugar.<br>
  Use no nosso servidor ou instale no seu, de graça.
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/src/features/landing/screens/overview-dark.webp">
    <img src="web/src/features/landing/screens/overview-light.webp" alt="Visão geral do Plannu com dados de exemplo: receitas e despesas do mês, saldo das contas e faturas dos cartões" width="900">
  </picture>
</p>

> **English summary.** Plannu is a free and open source (AGPL-3.0) personal finance web app in Brazilian Portuguese: accounts, credit cards and bills, budget, emergency reserve, investments, reports, statement import (OFX, CSV, B3). Self-host it for free, or use the hosted version for R$ 19.90 a month, which pays for the server. Stack: Next.js 16, Spring Boot 4 (Java 25), Postgres, Keycloak.

## O que é

O Plannu ajuda a ver para onde vai o seu dinheiro. Você registra (ou importa) o que entra e o que sai, e ele organiza o mês: quanto já foi, quanto ainda dá para gastar, quando as faturas fecham e vencem e como a reserva e os investimentos evoluem. Foi feito para o Brasil: valores em reais, faturas de cartão com dia de fechamento e vencimento, extratos OFX e CSV, notas de corretagem da B3.

## Recursos

- Contas, cartões de crédito e faturas, com parcelas e contas fixas
- Lançamentos com categorias, tags, anexos e transferências
- Orçamento por partes da renda, mostrando o que ainda sobra em cada uma
- Reserva de emergência com metas, etapas e rendimento
- Investimentos e carteira: renda fixa, fundos, ações e cripto
- Importação de extratos OFX e CSV e de notas da B3
- Relatórios, agenda de contas a pagar e exportação de todos os seus dados
- Tema claro e escuro, no computador e no celular
- Conexão com assistentes de IA pelo protocolo MCP: o assistente consulta e lança no Plannu, com login e as mesmas regras das telas (veja [docs/mcp.md](docs/mcp.md))

O Plannu não se conecta sozinho ao banco. O Open Finance entra pelo seu assistente de IA, por um conector somente leitura.

## Duas formas de usar

| | No seu servidor | Plannu Cloud |
|---|---|---|
| Preço | Grátis, sem limite de tempo | R$ 19,90 por mês, uma ajuda de custo que paga o servidor |
| Quem cuida do servidor | Você | A gente |
| Dados | Ficam com você | Ficam no nosso servidor ([política de privacidade](web/src/app/privacidade/page.tsx)) |
| Código e recursos | Os mesmos | Os mesmos |

Não há período de teste gratuito: há uma demonstração com dados de exemplo (o link aparece na página inicial quando ela estiver no ar).

## Rodar na sua máquina

Este é o **ambiente de desenvolvimento**. Para colocar no ar, use o pacote de produção: [docs/deploy.md](docs/deploy.md).

Precisa de Docker, Node 24 e um JDK 25 registrado em `~/.m2/toolchains.xml`.

```bash
# 1. Banco e login (Postgres na porta 5439, Keycloak na 8180)
cd infra
cp .env.example .env            # preencha as senhas
docker compose up -d

# 2. A API (porta 8080; Swagger em http://localhost:8080/swagger-ui.html)
cd ../api
./mvnw spring-boot:run

# 3. O site (porta 5175)
cd ../web
npm install
cp .env.example .env.local      # preencha AUTH_SECRET, AUTH_URL e AUTH_KEYCLOAK_ID, _SECRET e _ISSUER
npm run dev
```

Abra http://localhost:5175. As variáveis de cada parte estão comentadas em `infra/.env.example` e `web/.env.example`. O dono da instalação (que nunca paga) é definido na API, em `PLANNU_BILLING_COMP_EMAILS` (veja `docs/billing.md`).

### Hospedar por conta própria

Hospedar é rodar essas mesmas quatro peças (Postgres, Keycloak, API e site) num servidor seu, com HTTPS e domínio próprios. Quem hospeda responde pelos dados, pelas cópias de segurança e pela segurança do servidor. O pacote de `infra/production/` traz tudo num `.env` só, com HTTPS automático, backup diário e scripts para atualizar, voltar atrás e restaurar. O passo a passo está em [docs/deploy.md](docs/deploy.md). Ainda faltam imagens Docker publicadas (hoje cada um constrói as suas): contribuições são bem-vindas.

### Testes

```bash
cd web && npm run lint && npm run typecheck && npm test      # site
cd api && ./mvnw verify                                       # API (usa Testcontainers: o Docker precisa estar ligado)
cd web && npm run e2e                                         # ponta a ponta (veja web/e2e/serve-api.mjs)
```

## Como o projeto é organizado

| Pasta | O quê |
|---|---|
| `web/` | Site e BFF: Next.js 16 (App Router), React 19, Tailwind 4, Ark UI. Entrada com Auth.js e Keycloak, ações de servidor que chamam a API |
| `api/` | API em Java 25 e Spring Boot 4.2, monolito modular (Spring Modulith), JPA e Flyway, Postgres 18 |
| `auth-theme/` | Telas de login do Keycloak (Keycloakify) |
| `infra/` | `docker-compose.yml` para Postgres e Keycloak no ambiente local |
| `contracts/` | `openapi.yaml`, o contrato da API, gerado por um teste |
| `docs/` | Notas sobre cobrança, administração, MCP, multi-contas, exclusão de conta e próximos passos |

Regras de domínio que valem saber: dinheiro é guardado em centavos com sinal (despesa negativa); uma transferência é uma linha só; uma compra no cartão feita a partir do dia de fechamento vai para a fatura seguinte; a diferença de uma fatura paga a menos ou a mais passa para a próxima.

## Contribuir

Erros, ideias e correções são bem-vindos: leia o [CONTRIBUTING.md](CONTRIBUTING.md). Quem usa um assistente de código encontra a estrutura e as regras no [AGENTS.md](AGENTS.md). Falhas de segurança: [SECURITY.md](SECURITY.md). Todos seguem o [Código de Conduta](CODE_OF_CONDUCT.md).

## Licença

[GNU AGPL-3.0](LICENSE). Qualquer pessoa pode usar, estudar, modificar e hospedar o Plannu, de graça. Quem oferece uma versão modificada a outras pessoas, inclusive como serviço na internet, publica o código dessa versão. Para uso próprio, não há nada a publicar.

Criado por Victor Rocha, da Yelvo. Os ícones são do conjunto Solar, de 480 Design (CC BY 4.0), e a fonte é a Figtree (SIL OFL).
