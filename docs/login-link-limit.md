# Limite do link de acesso por e-mail

**O problema.** O link de acesso é enviado pelo Keycloak (extensão `keycloak-magic-link`, da Phase Two) quando o formulário de e-mail é enviado. Hoje qualquer pessoa pode mandar esse formulário quantas vezes quiser com o e-mail de outra pessoa e encher a caixa dela. A extensão não tem limite próprio (conferido nas classes do jar: só há o Cloudflare Turnstile opcional), e o Keycloak só conta tentativas **falhas** na proteção contra força bruta; pedir link não falha.

**Onde dá para limitar.** O formulário vai direto do navegador ao Keycloak (`POST /realms/plannu/login-actions/authenticate`); o web não está no caminho, então limitar em `/login/start` não pegaria quem fala direto com o Keycloak. O único ponto que vê o endereço e quem chama antes do Keycloak escrever na caixa de alguém é o proxy que fica na frente do Keycloak em produção. A entrega é isso: `infra/proxy/nginx.conf` + `infra/proxy/login-limit.js`.

## O que faz

Só no `POST` do formulário de e-mail:

- **Por endereço:** no máximo 3 links por janela de 10 minutos para o mesmo e-mail (sem diferenciar maiúsculas nem espaços nas pontas). O 4º recebe 429 com a página "Foram pedidos links demais para este e-mail. Aguarde alguns minutos e tente de novo." e `Retry-After`. Um pedido recusado também conta, então insistir não ajuda. Só um hash do endereço fica na memória do nginx, por 20 minutos.
- **Por quem chama:** 10 envios do formulário por minuto por endereço de IP, com rajada de 5 (`limit_req`). Quem corrige um erro de digitação não chega perto.
- Mostrar o formulário (GET), o login com Google e o resto do Keycloak não são limitados.

## Como provar

`infra/proxy/test-login-limit.sh` (precisa de Docker, usa uma rede própria e a porta 18088, e remove o que criou): sobe o nginx com esta configuração na frente de um Keycloak de mentira que devolve o corpo recebido, e confere 11 coisas: o 1º ao 3º passam, o 4º é 429, o mesmo e-mail com outra caixa e espaços também, outro e-mail passa, o GET não conta, o corpo chega inteiro ao Keycloak, o resto das páginas não é limitado e o chamador que passa da rajada leva 429. Resultado atual: `ALL OK`.

## Como usar em produção

1. O nginx fica entre a internet (ou o CDN) e o Keycloak: `upstream keycloak` aponta para ele e `listen`/TLS são seus. Precisa do módulo njs (a imagem oficial `nginx` já traz).
2. **Atrás de CDN ou balanceador**, configure `real_ip_header` e `set_real_ip_from`; sem isso todo mundo parece ter o IP do balanceador e o limite por IP vira um limite global.
3. O nome do realm (`plannu`) está no caminho do `location`; ajuste se mudar.
4. Com mais de uma instância do nginx, cada uma conta sozinha (o dicionário é local): o limite efetivo é de 3 por instância. Uma instância na frente do Keycloak resolve.

## O que o proxy recusa com 400

O Keycloak lê o primeiro valor de um campo repetido, mas o njs entrega uma lista: sem cuidado cada pedido teria outra impressão digital e o limite nunca contaria. Por isso o proxy responde 400, sem contar nem repassar, a todo `POST` do formulário que tenha o campo `username` repetido (mesmo com o mesmo valor), `username` na query string, ou um corpo que não seja `application/x-www-form-urlencoded` (multipart, JSON, sem tipo). O navegador só manda o formato normal. Escritas diferentes do mesmo endereço (maiúsculas, espaços nas pontas, `+` e `%20`, `%40` ou `@`, campos extras) caem na mesma caixa. Tudo está em `test-login-limit.sh`.

## O que não cobre

- **Quem chama o Keycloak sem passar pelo proxy** (a porta 8180 aberta na internet): o Keycloak tem que ficar acessível só pelo proxy.
- **Muitos endereços de IP** (uma rede de máquinas) contra o mesmo e-mail: o limite por endereço cobre (3 por 10 minutos, de qualquer lugar). Muitos e-mails diferentes a partir de muitos IPs não é coberto, e custa ao atacante endereços, não à vítima.
- **Apelidos do mesmo e-mail** (`ana+1@gmail.com`, pontos no Gmail) são endereços diferentes para o limite e a mesma caixa para quem recebe: dá para mandar 3 por apelido. O limite por IP continua valendo.
- **Janela fixa:** na virada da janela dá para pedir até 3 + 3 em poucos segundos.
- **O e-mail do próprio Keycloak** (verificação, ações por administrador) não passa por esse formulário.
- **Desenvolvimento local** (sem proxy): sem limite. O compose de desenvolvimento não tem proxy.
- Um **desafio de robô** (Cloudflare Turnstile, já presente na extensão) não foi ligado: exige conta e chaves no Cloudflare e manda o visitante para um terceiro. É a camada seguinte se isso não bastar, e fica como decisão do dono.
- Uma **extensão do Keycloak** (um autenticador próprio com contagem no banco) limitaria por endereço sem proxy, em qualquer instância. Não foi feita porque é um artefato Java novo para manter, com dependência do Keycloak; fica como alternativa se o proxy não puder ser usado.
