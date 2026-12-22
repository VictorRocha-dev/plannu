# Próximas funcionalidades

Ideias do Victor para o Plannu, anotadas a partir de 12/12/2026. A ordem não é prioridade, e o que já foi feito sai da lista.

## Antes de lançar como SaaS

Anotado em 15/12/2026. A base já existe e roda só no computador do Victor: contas com um banco por pessoa, login por Google ou link por e-mail, "Criar conta" com aceite dos termos, Minha conta, Preços, Assinatura com o Asaas de teste e a página inicial para visitantes. Nada foi publicado. Falta:

- **Canal de contato:** hoje os Termos e a Política de privacidade não mostram e-mail (COMPANY_EMAIL_CONTATO e COMPANY_EMAIL_ENCARREGADO vazios) e dizem "pelos canais de contato informados no site". Antes do lançamento público esse canal precisa existir (e-mail ou formulário): a LGPD pede um meio de falar com o encarregado, e o reembolso de 7 dias é pedido por ele.
- **Carregamento entre telas:** uma barra fina no topo enquanto a próxima tela carrega (top loader) e um esqueleto (skeleton) em todas as telas, já que os dados deixam de estar no computador e passam a vir de um banco na nuvem.
- **Onboarding da conta nova:** hoje quem cria conta cai num Plannu vazio. Guiar os primeiros passos: criar a primeira conta e o primeiro cartão, importar um extrato OFX ou CSV, conhecer a demonstração.
- **Tela de login:** refazer o visual (o fluxo funciona; o problema é o estilo).
- **Minha conta (perfil):** refazer o visual.
- **Proteção do login** (22/12/2026):
  - antes de lançar: limite de envio do link de acesso por e-mail e por IP, porque hoje dá para pedir links em massa para o e-mail de outra pessoa;
  - depois, só se houver abuso: Cloudflare Turnstile no formulário do link. A extensão do Keycloak que já usamos traz suporte a ele;
  - ideia do Victor para o futuro: um sistema de segurança mais completo, a detalhar.
- **Código aberto e ajuda de custo** (decidido pelo Victor em 21/12/2026):
  - o código é liberado para quem quiser hospedar por conta própria, sem pagar nada;
  - quem não quiser hospedar usa o nosso servidor: 7 dias grátis e depois uma ajuda de custo de R$ 19,90 por mês, que paga o servidor;
  - no aviso do teste, em Assinatura e em Preços, "Hospedar por conta própria" aparece ao lado de "Assinar";
  - uma configuração de instalação própria desliga teste, cobrança e bloqueio;
  - o bloqueio de edição precisa valer também na API, e não só no site;
  - antes de abrir: aplicar a licença MIT (decidido em 22/12/2026), limpar o histórico do git e escrever o guia de instalação.
- **Assinatura:** refazer o visual.
- **Pagamento dentro do Plannu (próximo passo, já aprovado):** hoje o Asaas abre a fatura numa tela separada, e o Victor prefere pagar sem sair do app. A API do Asaas permite:
  - Pix: mostrar o QR Code e o "copia e cola" na própria tela;
  - boleto: mostrar a linha digitável e o link do PDF;
  - cartão: formulário no Plannu, enviado ao Asaas pelo servidor. Os dados do cartão passam pelo nosso servidor, então nunca são gravados nem aparecem em logs. Também dá para guardar só o token do cartão para as renovações.
- **Testes de ponta a ponta que faltam:**
  - assinar no Asaas de teste (mensal e anual);
  - aviso de pagamento chegando pelo webhook;
  - atraso e cancelamento;
  - app só leitura depois do vencimento;
  - login com Google de uma conta nova;
  - exportar e excluir a conta.
- **Pendências técnicas:**
  - excluir a conta também cancela a assinatura no Asaas;
  - limpeza das contas de teste abandonadas (por enquanto só listar);
  - limite de requisições compartilhado entre servidores;
  - projeto "Plannu" próprio no Google Cloud;
  - Turso e Vercel;
  - dados da empresa e revisão jurídica dos termos e da privacidade;
  - nota fiscal automática pelo Asaas.
- Refazer a tela de login e o onboarding, depois da migração para a API Spring. O tema de login atual (auth-theme) é provisório.

## Orçamento, depois da primeira versão

O Orçamento já existe no Plannu: a pessoa escolhe um valor para o mês, divide em quantas partes quiser e, ao lançar um gasto, diz de qual parte ele é. Para depois:

- Sugerir os valores com IA, junto com a ideia da reserva.
- Dividir por porcentagem, além de por valor: 20% em renda fixa, 10% no dia a dia. Ajuda quem não sabe o valor de cabeça. Sugestão recebida em 22/12/2026.
- Um botão "Lançar" dentro de cada parte do Orçamento, que abre o novo lançamento já com aquela parte escolhida, sem ir à Visão geral ou aos Lançamentos. Sugestão recebida em 22/12/2026.

## Investimentos, depois da primeira versão

Os Investimentos já existem no Plannu: a pessoa conta o que tem (renda fixa, fundos, ações, FIIs, ETFs, BDRs e cripto) e vê quanto vale hoje, quanto rendeu e como está dividido. Para depois:

- Uma lista "Em alta", com o que mais se negocia, sem dizer o que comprar.
- Ações e ETFs dos Estados Unidos.
- Imposto de renda: o que declarar e o que pagar nas vendas.
- Aplicações que se repetem todo mês.
- Os investimentos contando nas partes de guardar dinheiro do Orçamento.

Um cuidado antes de abrir para o público: os preços vêm de endereços do Yahoo Finance que não são oficiais, e a lista gratuita da brapi pode mudar. Rever as duas fontes antes disso.

## Importar extratos e investimentos

Pedido em 15/12/2026.

- Extrato OFX (o formato que quase todo banco e cartão exporta), e CSV como alternativa: escolher a conta ou o cartão, ver uma prévia, pular o que já existe e sugerir a categoria pelo histórico.
- Investimentos pela B3 (Área do Investidor), que reúne todas as corretoras: as planilhas de negociação (compras e vendas) e de movimentação (dividendos, JCP, rendimentos de FII). A planilha de posição pode servir para conferir o resultado.
- Depois: as notas de corretagem em PDF de cada corretora, que são mais trabalhosas de ler.

## Quando a reserva fica completa

Hoje a tela mostra o rendimento e pergunta o que a pessoa quer fazer agora: aumentar a reserva, começar a investir ou só deixar rendendo. Para depois:

- Reserva dividida entre vários bancos e dinheiro vivo, com o rendimento de cada parte.

## Reserva de emergência com IA

A reserva já existe no Plannu: a pessoa escolhe o valor, acompanha as etapas, o rendimento pelo CDI e o plano por mês. Para depois, um passo a passo para quem ainda não sabe quanto guardar:

1. Conectar o Open Finance, que traz o histórico anterior. Sem ele, usar o que já está lançado.
2. A IA analisa os custos fixos dos últimos 12 meses, ou do período que houver.
3. Ela sugere a reserva ideal e quanto guardar por mês, a partir da renda e dos gastos.
4. A pessoa ajusta os valores e começa.

## Segurança reforçada

Pedido em 22/12/2026, para depois do lançamento.

- Verificação contra robôs (Turnstile) no login, no cadastro e no pagamento.
- Iscas para robôs e agentes de IA: endereços e campos que uma pessoa não vê, para reconhecer e bloquear quem os usa.
- Proteção contra ataques de negação de serviço (DDoS) na frente do servidor.
- Limite de pedidos compartilhado, quando houver mais de uma instância do site ou da API.

## Assistente de IA (bem mais para frente)

Uma IA para conversar sobre as próprias finanças.

## Ideias citadas antes

- Metas e plano para sair das dívidas
- Open Finance, para trazer os lançamentos do banco automaticamente

## A definir antes de começar

- Como a reserva, as partes do salário e as metas se relacionam, para não virarem três telas parecidas.
- Onde a IA roda e quais dados saem do computador.
