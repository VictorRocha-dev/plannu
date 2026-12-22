# Segurança

O Plannu guarda dados financeiros de pessoas, então levamos relatos de segurança a sério.

## Como relatar uma falha

**Não abra uma issue pública** e não publique detalhes antes de a falha estar corrigida.

Use o relato privado de vulnerabilidades do GitHub: na página do repositório, abra a aba **Security**, escolha **Report a vulnerability** e descreva o problema. Só quem mantém o projeto vê o que você escrever.

Ajuda muito se o relato trouxer:

- o que acontece e qual o impacto (por exemplo, ler dados de outra conta);
- o passo a passo para repetir, com o endereço ou o endpoint envolvido;
- a versão ou o commit, e se foi no Plannu Cloud ou numa instalação própria;
- se possível, uma sugestão de correção.

Não use dados reais de outras pessoas nos testes. Não faça ataques que derrubem o serviço nem acesse contas que não sejam suas.

## O que esperar

Respondemos em até 7 dias corridos, dizendo se o relato foi aceito, e mantemos você informado até a correção. Depois dela, damos o crédito a quem relatou, se a pessoa quiser. Este é um projeto mantido por poucas pessoas: os prazos são de boa-fé, não um contrato.

## Versões com suporte

Só a versão mais recente da branch `main` recebe correções de segurança.

## Se você hospeda o Plannu

Quem instala o Plannu no próprio servidor cuida da segurança dele: atualizações, senhas fortes, HTTPS, cópias de segurança e acesso ao banco. Nunca publique os arquivos `.env` e troque todas as senhas de exemplo.

*English: please report vulnerabilities privately through GitHub's "Report a vulnerability" (Security tab), not in a public issue. We aim to answer within 7 days.*
