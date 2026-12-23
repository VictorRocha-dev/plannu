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
  <a href="https://plannu.com.br"><strong>plannu.com.br</strong></a> ·
  <a href="https://plannu.com.br/demo">Demonstração</a> ·
  <a href="https://plannu.com.br/docs">Documentação</a> ·
  <a href="docs/deploy.md">Hospedar no seu servidor</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-101E4C" alt="Licença MIT"></a>
  <img src="https://img.shields.io/badge/Next.js-16-101E4C" alt="Next.js 16">
  <img src="https://img.shields.io/badge/Spring%20Boot-4-101E4C" alt="Spring Boot 4">
  <img src="https://img.shields.io/badge/Postgres-18-101E4C" alt="Postgres 18">
</p>

<p align="center">
  <img src="web/src/features/landing/screens/overview-light.webp" alt="Visão geral do Plannu com dados de exemplo: receitas e despesas do mês, saldo das contas e faturas dos cartões" width="900">
</p>

> **English summary.** Plannu is a free and open source (MIT) personal finance web app in Brazilian Portuguese: accounts, credit cards and bills, budget, emergency reserve, investments, reports, statement import (OFX, CSV, B3). Self-host it for free, or use the hosted version for R$ 19.90 a month, which pays for the server. Stack: Next.js 16, Spring Boot 4 (Java 25), Postgres, Keycloak.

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

Não há período de teste gratuito: há uma [demonstração](https://plannu.com.br/demo) com dados de exemplo, sem cadastro.

## Instalar com o seu agente

Cole este pedido no Claude Code, Codex, Cursor, GitHub Copilot ou outro assistente de código. Ele baixa, configura e sobe o Plannu no seu computador:

```text
Busque https://plannu.com.br/agente.md e siga as instruções para instalar o Plannu no meu computador.
```

As instruções que ele segue estão em [web/public/agente.md](web/public/agente.md).

### Instalar à mão

Só precisa de Git e Docker. No Windows, use o Git Bash.

```bash
git clone https://github.com/VictorRocha-dev/plannu
bash plannu/infra/local/start.sh
```

A primeira vez leva alguns minutos. Depois abra http://localhost:5175 e entre com um e-mail: nesta instalação nenhum e-mail sai do computador, e o link de acesso aparece em http://localhost:8025. Para atualizar, rode `git pull` e o mesmo script. As senhas sorteadas ficam em `infra/local/.env`: guarde esse arquivo junto com as suas cópias.

### Hospedar por conta própria

Hospedar é rodar as mesmas quatro peças (Postgres, Keycloak, API e site) num servidor seu, com HTTPS e domínio próprios. Quem hospeda responde pelos dados, pelas cópias de segurança e pela segurança do servidor. O pacote de `infra/production/` traz tudo num `.env` só, com HTTPS automático, backup diário e scripts para atualizar, voltar atrás e restaurar. O passo a passo está em [docs/deploy.md](docs/deploy.md). Ainda faltam imagens Docker publicadas (hoje cada um constrói as suas): contribuições são bem-vindas.

### Desenvolver

Precisa de Docker, Node 24 e um JDK 25 registrado em `~/.m2/toolchains.xml`.

```bash
# 1. Banco e login (Postgres na porta 5439, Keycloak na 8180)
cd infra
cp .env.example .env            # preencha as senhas
npm --prefix ../auth-theme ci && npm --prefix ../auth-theme run build-keycloak-theme   # telas de login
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

### Testes

```bash
cd web && npm run lint && npm run typecheck && npm test      # site
cd api && ./mvnw verify                                       # API (usa Testcontainers: o Docker precisa estar ligado)
cd web && npm run e2e                                         # ponta a ponta (veja web/e2e/serve-api.mjs)
```

## Como o projeto é organizado

```mermaid
flowchart LR
    P[Navegador] --> W["web: telas e BFF<br/>Next.js"]
    IA[Assistente de IA] -->|MCP| A
    W -->|HTTP com o token do login| A["api: regras, contas e cobrança<br/>Spring Boot"]
    P --> K["Login<br/>Keycloak"]
    W --> K
    A --> D[(Postgres)]
    A --> S[Asaas]
```

O navegador não chama a API direto. O site tem uma camada fina em `web/src/server`, que guarda o login num cookie, chama a API e devolve os dados para as telas. As regras de negócio e o banco ficam só em `api/`.

| Pasta | O quê |
|---|---|
| `web/` | Site e BFF: Next.js 16 (App Router), React 19, Tailwind 4, Ark UI. Entrada com Auth.js e Keycloak, ações de servidor que chamam a API |
| `api/` | API em Java 25 e Spring Boot 4.2, monolito modular (Spring Modulith), JPA e Flyway, Postgres 18 |
| `auth-theme/` | Telas de login do Keycloak (Keycloakify) |
| `infra/` | Instalação num computador (`local/`), pacote de produção (`production/`) e Postgres e Keycloak para desenvolver (`docker-compose.yml`) |
| `contracts/` | `openapi.yaml`, o contrato da API, gerado por um teste |
| `docs/` | Notas sobre cobrança, administração, MCP, multi-contas, exclusão de conta e próximos passos |

Regras de domínio que valem saber: dinheiro é guardado em centavos com sinal (despesa negativa); uma transferência é uma linha só; uma compra no cartão feita a partir do dia de fechamento vai para a fatura seguinte; a diferença de uma fatura paga a menos ou a mais passa para a próxima.

## Contribuir

Erros, ideias e correções são bem-vindos: leia o [CONTRIBUTING.md](CONTRIBUTING.md). Quem usa um assistente de código encontra a estrutura e as regras no [AGENTS.md](AGENTS.md). Falhas de segurança: [SECURITY.md](SECURITY.md). Todos seguem o [Código de Conduta](CODE_OF_CONDUCT.md).

## Licença

[MIT](LICENSE). Qualquer pessoa pode usar, estudar, modificar, hospedar e distribuir o Plannu, inclusive comercialmente. Basta manter o aviso de direitos autorais e o texto da licença.

Criado por Victor Rocha, da Yelvo. Os ícones são do conjunto Solar, de 480 Design (CC BY 4.0), e a fonte é a Figtree (SIL OFL).
