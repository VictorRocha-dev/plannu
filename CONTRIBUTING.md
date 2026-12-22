# Como contribuir com o Plannu

Obrigado por querer ajudar. Você não precisa programar: relatar um erro, sugerir uma ideia ou apontar um texto confuso já ajuda.

*English: bug reports, ideas and pull requests are welcome. Code, commits and comments are in English; text shown to users is in Brazilian Portuguese. By contributing you agree your work is released under AGPL-3.0.*

## Antes de começar

- Procure nas issues abertas se alguém já falou do assunto.
- Para uma mudança grande (uma tela nova, uma dependência, mexer na estrutura), abra uma issue antes e conte o problema que ela resolve. Assim ninguém perde tempo com um caminho que não vai ser aceito.
- Falha de segurança não vai em issue pública: veja o [SECURITY.md](SECURITY.md).
- Todos seguem o [Código de Conduta](CODE_OF_CONDUCT.md).

## Rodar o projeto

O passo a passo está no [README.md](README.md). Em resumo: `docker compose up -d` em `infra/`, `./mvnw spring-boot:run` em `api/` e `npm run dev` em `web/`.

## Antes de abrir o pull request

Rode o que mudou. A integração contínua roda tudo isso e só aceita com tudo verde.

- Em `web/`: `npm run lint`, `npm run typecheck` e `npm test`. Se mexeu numa tela, confira também no navegador, no claro e no escuro, no celular e no computador.
- Em `api/`: `./mvnw verify` (precisa do Docker ligado). Se mudou um endpoint ou um DTO, o teste reescreve o `contracts/openapi.yaml`: inclua esse arquivo no commit e rode `npm run api:types` em `web/`.
- Escreva ou ajuste testes para o que você mudou. Os limites de cobertura não podem baixar.

## Convenções

- Código, nomes, testes, comentários e commits em inglês. Textos que a pessoa usuária lê, em português do Brasil, em frases curtas.
- Commits no padrão [Conventional Commits](https://www.conventionalcommits.org): `feat(web): ...`, `fix(api): ...`, `docs: ...`. A integração contínua confere cada commit.
- Um pull request resolve uma coisa. Evite misturar uma funcionalidade com uma reorganização grande.
- Reaproveite os componentes de `web/src/components` antes de criar outro. Não adicione dependências sem combinar na issue.
- Dinheiro é sempre inteiro em centavos, nunca decimal.
- Nunca inclua senhas, chaves, arquivos `.env` nem dados reais de pessoas em código, testes ou capturas de tela.
- O `AGENTS.md` resume a estrutura e as regras para quem usa um assistente de código. Vale para pessoas também.

## Licença

O Plannu usa a licença [AGPL-3.0](LICENSE). Ao enviar uma contribuição, você concorda que ela seja distribuída sob a mesma licença. Não há CLA.
