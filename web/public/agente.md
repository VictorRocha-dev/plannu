# Instalar o Plannu

Instruções para um agente de código (Claude Code, Codex, Cursor, GitHub Copilot ou outro) instalar o Plannu no computador da pessoa que fez o pedido. Plannu é um app de finanças pessoais de código aberto (MIT): https://github.com/VictorRocha-dev/plannu

Rode os comandos você mesmo e fale com a pessoa em português, em frases curtas. Pare e pergunte só quando este guia pedir.

## Antes de começar

- Tudo roda dentro do Docker. Não instale Java, Node nem Postgres.
- Precisa de Git, Docker com Compose v2, cerca de 4 GB de memória livre e 10 GB de disco.
- No Windows, rode os comandos no Git Bash, que vem com o Git.
- Não mostre, não copie e não envie o conteúdo de nenhum arquivo `.env`.
- Nunca apague volumes do Docker (`docker compose down -v`, `docker volume rm`, `docker system prune --volumes`): os dados da pessoa ficam neles.

## 1. Confira o Docker

```bash
docker info
docker compose version
```

Se o Docker não estiver instalado, mostre https://docs.docker.com/get-started/get-docker/ e espere a pessoa instalar. Se estiver instalado e desligado, peça para ela abrir o Docker Desktop.

## 2. Baixe o código

Numa pasta que a pessoa vá manter, como a pasta pessoal dela:

```bash
git clone https://github.com/VictorRocha-dev/plannu
```

Se a pasta `plannu` já existir, não a apague: veja "Atualizar" abaixo.

## 3. Suba o Plannu

```bash
bash plannu/infra/local/start.sh
```

O script sorteia as senhas, constrói e liga banco, login, API e site, e só termina quando tudo responde. A primeira vez leva vários minutos: use um limite de tempo de pelo menos 20 minutos, ou rode em segundo plano.

Se uma porta estiver ocupada (5175, 8180, 8080 ou 8025), não encerre o programa que a usa e não apague o `.env`: o banco já foi criado com aquelas senhas. Troque só o número da porta (`WEB_PORT`, `LOGIN_PORT`, `API_PORT` ou `MAIL_PORT`) e rode o script de novo. Por exemplo, para o login:

```bash
sed -i.bak 's/^LOGIN_PORT=.*/LOGIN_PORT=8190/' plannu/infra/local/.env && rm plannu/infra/local/.env.bak
bash plannu/infra/local/start.sh
```

Depois que o Plannu subiu pela primeira vez, não mude mais as portas: o login guarda os endereços. Nos passos seguintes, use as portas que ficaram.

Se outra coisa falhar, leia `docker compose -f plannu/infra/local/compose.yml logs --tail 80` e explique a causa antes de tentar de novo.

## 4. Confira

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5175
```

Deve responder 200.

## 5. Diga à pessoa como entrar

1. Abra http://localhost:5175 e clique em **Entrar**.
2. Digite um e-mail. Nesta instalação nenhum e-mail sai do computador: o link de acesso aparece em http://localhost:8025.
3. Abra o link nesse endereço, crie a conta e siga o guia de primeiro uso.

Diga também que os dados ficam só neste computador, dentro do Docker, que a cópia de segurança é por conta dela, e que o arquivo `plannu/infra/local/.env` precisa ser guardado junto.

## Ligar você ao Plannu (opcional)

Pergunte se a pessoa quer que você consulte e lance no Plannu. No Claude Code:

```bash
claude mcp add --transport http --client-id plannu-mcp --callback-port 8976 plannu http://localhost:8080/mcp
```

Depois ela roda `/mcp` e entra com a conta dela. Em outros assistentes, use o endereço `http://localhost:8080/mcp` e o OAuth Client ID `plannu-mcp`, sem segredo. Quem usa o Plannu Cloud informa só `https://api.plannu.com.br/mcp`.

## Depois

- **Ligar de novo** (se o computador reiniciou e o site não abriu): `bash plannu/infra/local/start.sh`
- **Atualizar:** `git -C plannu pull --ff-only` e depois o mesmo `start.sh`. Os dados e as senhas continuam.
- **Desligar:** `docker compose -f plannu/infra/local/compose.yml stop`
- **Copiar os dados:** `docker compose -f plannu/infra/local/compose.yml exec -T postgres pg_dump -U plannu plannu > plannu-backup.sql`

## Colocar num servidor, com domínio próprio

Se a pessoa quiser abrir o Plannu na internet, não use `infra/local`. Siga `plannu/docs/deploy.md`, que usa `infra/production`. Antes, pergunte o endereço do servidor, o domínio e o serviço de envio de e-mail. Senhas e chaves de outros serviços a pessoa digita ela mesma no `.env` do servidor: não peça que ela cole na conversa. Confirme com ela antes de mudar o DNS ou apagar qualquer coisa.
