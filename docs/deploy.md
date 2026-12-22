# Publicar o Plannu num servidor

Um servidor Linux com Docker roda tudo: site, API, login (Keycloak), banco (Postgres), HTTPS automático e backup diário. Os arquivos ficam em `infra/production/`. Este guia vai do servidor vazio ao site no ar, e termina com a rotina: atualizar, voltar atrás, restaurar e mudar de servidor.

```
internet --80/443--> caddy --+--> site (web) ------> API ----> Postgres
                             +--> API: só o webhook do Asaas e o MCP
                             +--> limite de links de login --> Keycloak --> Postgres
```

Só o Caddy abre portas. Banco, API e Keycloak conversam em redes internas do Docker.

## O que você precisa

| O quê | Para quê |
|---|---|
| Servidor com Ubuntu 26.04 ou 24.04 LTS, só o sistema, sem painel nem template de aplicativo | Rodar tudo |
| Domínio, com acesso ao DNS | Três endereços: site, login e API |
| Um serviço de envio de e-mail com SMTP (exemplo aqui: Resend) | Sem e-mail ninguém entra: o login é um link |
| Conta Asaas com chave de API | Só se você for cobrar |

**Tamanho.** Parado, com uma conta de teste, o conjunto usou cerca de 1,4 GB de memória, e os limites de `compose.yml` somam 3,3 GB. Com 8 acessos seguidos ao mesmo tempo passou a 1,5 GB. Um servidor de **4 GB de memória, 2 vCPU e 40 GB de disco** serve, com as imagens construídas no seu computador (passo 5). Com 8 GB ou mais dá para construir no próprio servidor. Funciona em processador comum (amd64) e em ARM (arm64).

## 1. Preparar o servidor

Instale o Ubuntu limpo pelo painel do provedor e cadastre a sua chave SSH. Isso apaga o que houver no servidor. Entre como `root` e rode:

```bash
apt update && apt -y upgrade
apt -y install ca-certificates curl git openssl ufw unattended-upgrades

# Docker, pelo repositório oficial (https://docs.docker.com/engine/install/ubuntu/)
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
tee /etc/apt/sources.list.d/docker.sources <<FIM
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "$VERSION_CODENAME")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
FIM
apt update
apt -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Firewall: SSH, HTTP e HTTPS
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443 && ufw --force enable

# 2 GB de swap: folga para um pico de memória num servidor de 4 GB
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

# Um usuário para o dia a dia, com a mesma chave SSH
adduser --disabled-password --gecos "" plannu
usermod -aG docker plannu
install -d -m 700 -o plannu -g plannu /home/plannu/.ssh
install -m 600 -o plannu -g plannu /root/.ssh/authorized_keys /home/plannu/.ssh/
```

Abra **outro** terminal e confira que `ssh plannu@IP_DO_SERVIDOR` entra. Só depois desligue o login por senha:

```bash
echo 'PasswordAuthentication no' > /etc/ssh/sshd_config.d/00-plannu.conf
systemctl restart ssh
```

O grupo `docker` equivale a administrador do servidor: não o dê a mais ninguém. O Docker passa por cima do `ufw` nas portas que publica; por isso só o Caddy publica portas.

## 2. DNS

Crie três registros **A** com o IP do servidor. Exemplo para `plannu.com.br`:

| Nome | Endereço | Variável |
|---|---|---|
| `@` (e `www`) | plannu.com.br | `APP_DOMAIN` (e `REDIRECT_DOMAINS` para o www) |
| `auth` | auth.plannu.com.br | `AUTH_DOMAIN` |
| `api` | api.plannu.com.br | `API_DOMAIN` |

- **Não mexa nos registros MX e TXT que já existem.** Eles fazem o e-mail do domínio chegar. Se já houver um A ou CNAME em `@` ou `www` (página de estacionamento), troque só ele.
- Não crie AAAA (IPv6). Com a rede padrão do Docker, todo visitante de IPv6 pareceria ter o mesmo endereço, e o limite de login valeria para todos juntos.
- Confira antes de seguir: `getent hosts auth.plannu.com.br` deve mostrar o IP do servidor. Sem isso o certificado HTTPS não sai.

## 3. E-mail

Qualquer SMTP com STARTTLS (porta 587) serve. Com o Resend:

1. Crie a conta e adicione o domínio. Ele mostra os registros DNS para criar.
2. Crie **exatamente** esses registros, ao lado dos que existem. O SPF e o MX do Resend ficam num subdomínio (`send`), então o SPF principal do domínio, o que termina em `-all`, continua como está. Nunca tenha dois registros SPF no mesmo nome.
3. Espere o domínio aparecer como verificado e crie uma chave só de envio.
   A caixa do remetente não precisa existir para enviar, mas uma resposta a ela se perde.
4. No `.env`: `SMTP_HOST=smtp.resend.com`, `SMTP_USER=resend`, `SMTP_PASSWORD=` a chave, `MAIL_FROM_ADDRESS=no-reply@plannu.com.br`.

O plano grátis tem limite diário (100 por dia, segundo guias de terceiros; confira no site). Cada login gasta um e-mail: num lançamento isso acaba rápido.

## 4. Código e configuração

No servidor, como `plannu`:

```bash
git clone ENDERECO_DO_REPOSITORIO plannu
cd plannu
infra/production/scripts/init-env.sh     # cria o .env e sorteia os segredos internos
nano infra/production/.env
```

Repositório privado: crie uma chave no servidor (`ssh-keygen -t ed25519`) e cadastre a pública no GitHub em **Settings > Deploy keys**, só leitura.

Preencha no `.env` (cada variável está explicada nele):

| Grupo | Variáveis |
|---|---|
| Obrigatórias | `APP_DOMAIN`, `AUTH_DOMAIN`, `API_DOMAIN`, `ACME_EMAIL`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM_ADDRESS` |
| Quem responde pelo serviço | `COMPANY_*` (aparecem nos termos e na privacidade), por exemplo `COMPANY_EMAIL_CONTATO=suporte@plannu.com.br` e o mesmo em `COMPANY_EMAIL_ENCARREGADO`. Essa caixa precisa existir e ser lida |
| Para o site aparecer nas buscas | `NEXT_PUBLIC_SITE_URL=https://plannu.com.br` |
| Tema claro ou escuro igual no login | `NEXT_PUBLIC_THEME_COOKIE_DOMAIN=.plannu.com.br` |
| Assistentes de IA | `NEXT_PUBLIC_MCP_URL=https://api.plannu.com.br/mcp` |
| Demonstração | `PLANNU_DEMO_ENABLED=true` e `NEXT_PUBLIC_DEMO_URL=https://plannu.com.br/demo` |
| Cobrança | veja o passo 6 |

A demonstração é o mesmo site construído uma segunda vez para `/demo`, num contêiner só dela (`web-demo`). Ela não tem conta, login nem sessão: o servidor lê os dados de exemplo na API, que recusa qualquer mudança. Quem está com a própria conta aberta continua nela em outra aba.

**Guarde uma cópia do `.env` num gerenciador de senhas.** Sem ele um backup não volta.

Decida **antes da primeira subida** a demonstração e o login com Google: o Keycloak lê essas opções uma vez só, ao criar o realm. Depois, a mudança é feita no console dele. Para o Google, o endereço de retorno a cadastrar é `https://AUTH_DOMAIN/realms/plannu/broker/google/endpoint`.

## 5. Subir

**Servidor de 4 GB: construa no seu computador.** Construir pede mais memória do que sobra nele. Com o Docker aberto e o mesmo commit do servidor:

```bash
infra/production/scripts/ship-images.sh plannu@IP_DO_SERVIDOR   # no seu computador (Git Bash no Windows)
infra/production/scripts/deploy.sh --no-build                   # no servidor
```

O primeiro script descobre se o servidor é amd64 ou arm64 e manda as imagens por SSH (cerca de 630 MB por versão). Não usa registro de imagens, e os segredos não saem do servidor.

**Servidor de 8 GB ou mais:** um comando só, no servidor.

```bash
infra/production/scripts/deploy.sh
```

O `deploy.sh` sobe tudo na ordem certa, espera ficar saudável e confere os três endereços por dentro. No fim diz `No ar`. Depois, do seu computador:

1. Abra o site e veja o cadeado do navegador (o certificado é do Let's Encrypt).
2. Entre com o seu e-mail e siga o link recebido. Veja se ele não caiu no spam.
3. Abra o painel de administração para você: `infra/production/scripts/grant-admin.sh voce@exemplo.com`. Saia e entre de novo; o painel fica em `/admin`.

## 6. Cobrança com o Asaas

Só a chave não basta: o Asaas também precisa avisar o Plannu quando alguém paga.

1. No `.env`: `PLANNU_BILLING_ENABLED=true`, `ASAAS_ENV=production`, `ASAAS_API_KEY='$aact_...'` (**entre aspas simples**, por causa do `$`) e o seu e-mail em `PLANNU_BILLING_COMP_EMAILS`, para nunca ser cobrado.
2. Rode `deploy.sh` de novo (com `--no-build` se as imagens vieram do seu computador).
3. No Asaas, crie o webhook (campos e eventos em [billing.md](billing.md#3-webhook)). A URL é **`https://API_DOMAIN/billing/webhook`**, por exemplo `https://api.plannu.com.br/billing/webhook`. O Auth Token é o valor de `ASAAS_WEBHOOK_TOKEN` do `.env`.

### Ir ao ar antes de o Asaas liberar a conta

Dá para publicar já e ligar a cobrança depois, mudando o `.env` e rodando `deploy.sh`. Há dois jeitos de esperar:

| | Cobrança desligada (`PLANNU_BILLING_ENABLED` vazio) | Ligada, sem chave (`true` e `ASAAS_API_KEY` vazia) |
|---|---|---|
| Página de preços | Igual: mostra R$ 19,90 e "Assinar o Plannu Cloud" | Igual |
| Quem se cadastra | Entra de graça e usa tudo | Para na tela "Falta só assinar para começar" e não consegue pagar |
| Quando a cobrança passa a funcionar | Quem entrou de graça cai na tela de assinatura e só volta ao que lançou depois de pagar | Nada muda para quem já se cadastrou: agora consegue pagar |

Para um lançamento aberto, nenhum dos dois é bom: um promete preço e não cobra, o outro convida e não deixa pagar. Prefira publicar sem divulgar, com a cobrança desligada, só para você e convidados. Antes de ligar, libere os convidados em **Administração > Acessos gratuitos**.

Vale ensaiar antes com `ASAAS_ENV=sandbox` e a chave do sandbox. Da API, a internet só alcança esse webhook, `/mcp` e os metadados de login do MCP; o resto responde 404.

## Rotina

| Quero | Comando (na pasta `plannu`) |
|---|---|
| Atualizar (servidor de 4 GB) | `ship-images.sh` no seu computador; no servidor, `git pull && infra/production/scripts/deploy.sh --no-build` |
| Atualizar (8 GB ou mais) | `git pull && infra/production/scripts/deploy.sh` |
| Aplicar uma mudança do `.env` | o mesmo `deploy.sh`, sem `git pull`. `NEXT_PUBLIC_*` pede imagens novas |
| Voltar à versão anterior | `infra/production/scripts/rollback.sh` |
| Ver o estado | `docker compose -f infra/production/compose.yml ps` |
| Ver os logs | `docker compose -f infra/production/compose.yml logs --tail 100 -f api` |
| Ver memória e disco | `docker stats` e `df -h /` |

- Use os scripts para subir, nunca `docker compose up`: eles sabem qual versão está no ar.
- Cada atualização faz um backup antes e tira o site do ar por alguns segundos.
- `rollback.sh` volta o programa, não o banco. As migrações só acrescentam, e a versão anterior roda sobre o banco novo. O servidor guarda as imagens das três últimas versões e apaga as mais velhas.
- Trocar no `.env` a senha do banco ou um segredo do Keycloak depois da primeira subida não basta: o valor antigo está gravado neles.
- Os logs giram sozinhos: no máximo 50 MB por serviço.
- Crie um alerta externo gratuito (um monitor de uptime) para `https://APP_DOMAIN/`. O pacote não avisa ninguém quando algo cai.
- O console do Keycloak fica fechado. Para abrir só para você, ponha o seu IP em `ADMIN_ALLOWED_IPS`, rode `deploy.sh` e acesse `https://AUTH_DOMAIN/admin`. Esvazie depois.

## Backup

Todo dia às 03:30 (Brasília) o servidor salva os dois bancos e os anexos, e apaga o que passou de 14 dias (`BACKUP_AT`, `BACKUP_KEEP_DAYS`). O serviço `backup` fica `unhealthy` se passar 26 horas sem um backup bom.

Cada backup leva todos os anexos de novo: com 1 GB de anexos, 14 dias ocupam 14 GB. Num disco de 40 GB, baixe `BACKUP_KEEP_DAYS` para 7 quando os anexos passarem de 1 GB. O backup se recusa a rodar com menos de 3 GB livres, para não parar o banco por falta de disco.

**Esses backups ficam no mesmo servidor: se ele se perder, eles se perdem juntos.** Leve uma cópia para fora toda semana, do seu computador:

```bash
ssh plannu@IP_DO_SERVIDOR 'plannu/infra/production/scripts/export-backup.sh' > plannu-backup.tar
```

O arquivo tem os dados de todas as pessoas, sem criptografia: guarde em disco criptografado e apague os velhos.

Restaurar apaga o que veio depois do backup:

```bash
infra/production/scripts/restore.sh                      # lista
infra/production/scripts/restore.sh 2026-12-22_033000    # confere, pede confirmação e restaura
```

**Depois de restaurar**, refaça as exclusões de conta. Quem pediu para sair depois daquele backup volta a existir, com login e tudo. Procure no histórico do serviço de e-mail os assuntos de exclusão agendada e conta excluída enviados desde então.

## Mudar de servidor

Conte com cerca de uma hora, a maior parte esperando. No dia anterior, baixe o TTL dos três registros DNS para 300 segundos.

1. **Servidor novo:** faça o passo 1, clone o repositório e copie o mesmo `.env`. Nele, ponha `CADDY_EXTRA_OPTIONS=local_certs` (o domínio ainda aponta para o antigo, então o certificado de verdade não sairia) e rode `deploy.sh`.
2. **Servidor antigo:** pare o que grava e faça o último backup.
   ```bash
   docker compose -f infra/production/compose.yml stop web api login-proxy keycloak
   docker compose -f infra/production/compose.yml exec backup backup.sh
   ```
3. **Seu computador:** leve o backup de um para o outro.
   ```bash
   ssh plannu@ANTIGO 'plannu/infra/production/scripts/export-backup.sh' > mudanca.tar
   scp mudanca.tar plannu@NOVO:plannu/
   ```
4. **Servidor novo:** `infra/production/scripts/restore.sh mudanca.tar`
5. **DNS:** troque o IP dos três registros A. Não mexa em MX nem TXT.
6. **Servidor novo:** quando `getent hosts` mostrar o IP novo, esvazie `CADDY_EXTRA_OPTIONS`, rode `deploy.sh` e entre no site. O webhook do Asaas não muda, porque o endereço é o mesmo; veja se a fila dele não ficou pausada.
7. Guarde o antigo desligado por alguns dias. Depois apague o servidor e o `mudanca.tar`.

## Oracle Cloud (gratuito, ARM)

A camada Always Free dá hoje 2 OCPU e 12 GB em ARM (`VM.Standard.A1.Flex`), o bastante para construir no servidor. As imagens ARM foram construídas e o conjunto inteiro subiu com elas em emulação; numa máquina da Oracle, nunca foi testado. O que muda:

1. **Duas portas para abrir.** Na rede da instância (VCN > Security List), crie regras de entrada para TCP 80, TCP 443 e UDP 443, de `0.0.0.0/0`. E a imagem Ubuntu da Oracle traz regras próprias de `iptables` que recusam o resto:
   ```bash
   sudo iptables -I INPUT 1 -p tcp -m multiport --dports 80,443 -j ACCEPT
   sudo iptables -I INPUT 1 -p udp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
   Pule as linhas do `ufw` do passo 1: os dois juntos se atrapalham. Confira de fora, com o site aberto no celular.
2. O usuário inicial é `ubuntu`, não `root`: comece com `sudo -i`.
3. **Riscos.** Pode faltar vaga ("out of host capacity") na sua região. A Oracle pode recolher uma máquina parada: 7 dias com CPU, rede e memória abaixo de 20%. Passar a conta para Pay as You Go ajuda com a falta de vaga e não cobra o que está no limite grátis, mas cobra o que passar. Tenha o backup fora dela.

## Atrás de um CDN

Sem ajuste, um CDN na frente (Cloudflare com a nuvem laranja, por exemplo) faz todo visitante parecer ter o IP do CDN, e os limites de login e de demonstração passam a valer para todos juntos. Antes de ligar, configure `trusted_proxies` no `Caddyfile` com as faixas do CDN. Este pacote não foi testado assim.

## O que este pacote não faz

- Não tem réplica: se o servidor cair, o site cai com ele.
- Não envia backup para fora sozinho nem avisa quando algo quebra.
- O Keycloak de produção é o 26.8.4, com as correções de segurança de 21/12/2026. O de desenvolvimento ainda é o 26.8.3.

## Fontes

Consultadas em 22/12/2026: [Keycloak em contêiner](https://www.keycloak.org/server/containers), [Keycloak atrás de proxy](https://www.keycloak.org/server/reverseproxy), [Keycloak 26.8.4](https://www.keycloak.org/2026/12/keycloak-2684-released), [Next.js standalone](https://nextjs.org/docs/app/api-reference/config/next-config-js/output), [Dockerfile do Spring Boot](https://docs.spring.io/spring-boot/reference/packaging/container-images/dockerfiles.html), [Docker no Ubuntu](https://docs.docker.com/engine/install/ubuntu/), [SMTP do Resend](https://www.resend.com/docs/send-with-smtp.md), [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).
