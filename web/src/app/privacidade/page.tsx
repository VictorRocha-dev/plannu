import type { Metadata } from "next";
import { contactsLine, legalEntity, reach } from "@/config/legal";
import { publicMetadata } from "@/features/landing/metadata";
import { LegalDocument } from "@/features/legal/LegalDocument";

export const metadata: Metadata = publicMetadata({ title: "Política de privacidade", description: "Quais dados o Plannu hospedado guarda, para quê, por quanto tempo e como você os exporta ou apaga, conforme a LGPD.", path: "/privacidade" });

export default function PrivacyPage() {
  const company = legalEntity();
  return (
    <LegalDocument title="Política de privacidade">
      <section>
        <h2>1. Controlador e encarregado</h2>
        <p>
          Esta política vale para o Plannu hospedado por nós. O controlador dos dados pessoais tratados nele é {company.razaoSocial}, CNPJ {company.cnpj}. O encarregado pelo tratamento de dados pessoais
          (DPO) pode ser contatado {reach(company.emailEncarregado)}. Esta política segue a Lei Geral de Proteção de Dados (Lei nº 13.709/2018, LGPD).
        </p>
        <p>
          Se você instalar o Plannu no seu próprio servidor, esta política não se aplica: quem hospeda é o controlador dos dados que guarda. Nós não temos acesso a esse servidor nem aos dados dele.
        </p>
      </section>
      <section>
        <h2>2. Dados que tratamos</h2>
        <ul>
          <li>Cadastro: nome, e-mail e, se você entrar com Google, a foto do perfil.</li>
          <li>Dados financeiros que você registra ou importa: contas, cartões, lançamentos, categorias, tags, orçamento, reserva, investimentos, compromissos e arquivos anexados (comprovantes, notas).</li>
          <li>Assinatura: situação do plano, datas e identificadores do pagamento no processador (Asaas). O CPF informado para a cobrança é enviado ao Asaas e não é guardado por nós. Não guardamos o número do seu cartão.</li>
          <li>Dados técnicos: registros de acesso (data, hora e endereço IP) e cookies essenciais de sessão.</li>
          <li>Aceite dos termos: a versão que você aceitou e a data e hora do aceite.</li>
        </ul>
        <p>Os dados de quem deixou de assinar recebem exatamente a mesma proteção dos dados de quem assina.</p>
      </section>
      <section>
        <h2>3. Para que usamos</h2>
        <ul>
          <li>Prestar o serviço que você contratou: guardar, calcular e mostrar suas finanças (execução de contrato, art. 7º, V).</li>
          <li>Autenticar seu acesso e proteger a conta contra uso indevido (execução de contrato e legítimo interesse, art. 7º, IX).</li>
          <li>Cobrar a assinatura e emitir documentos fiscais (execução de contrato e obrigação legal, art. 7º, II).</li>
          <li>Enviar mensagens sobre a conta: o link de acesso, avisos de cobrança e quatro e-mails da conta (boas-vindas, exclusão agendada, conta restaurada e conta excluída). Não enviamos publicidade sem o seu consentimento.</li>
        </ul>
        <p>Não vendemos seus dados e não os usamos para publicidade de terceiros.</p>
      </section>
      <section>
        <h2>4. Como os dados ficam separados</h2>
        <p>
          Os dados financeiros ficam em um banco de dados Postgres. Cada conta tem o seu espaço, e o próprio banco só entrega a uma conta as linhas que são dela (isolamento por linha), além dos controles
          da aplicação. Os anexos ficam guardados nos servidores do Plannu, ligados à sua conta. O acesso interno é restrito ao necessário para operar o serviço.
        </p>
      </section>
      <section>
        <h2>5. Com quem compartilhamos (suboperadores)</h2>
        <ul>
          <li>Asaas Gestão Financeira S.A. (Brasil): processamento dos pagamentos da assinatura.</li>
          <li>Google LLC (EUA): login com Google, quando você escolhe essa opção.</li>
          <li>Provedor de e-mail: envio dos e-mails com o link de acesso e dos avisos da conta.</li>
          <li>Provedor de hospedagem: a infraestrutura onde o Plannu e o banco de dados funcionam.</li>
        </ul>
        <p>Também podemos compartilhar dados quando a lei ou uma autoridade competente exigir.</p>
      </section>
      <section>
        <h2>6. Assistentes de IA e Open Finance</h2>
        <p>
          O Plannu não se conecta a bancos por conta própria e não envia seus dados a assistentes de IA. Só se você conectar o Plannu ao seu assistente (protocolo MCP), ele passará a acessar os dados da sua
          conta pelo conector, com a sua autorização, e o tratamento feito pelo assistente segue a política do provedor dele. O mesmo vale para o Belvo ou outro serviço de Open Finance que você conecte
          ao assistente: a relação é entre você e esse serviço. Você desconecta removendo o conector no assistente.
        </p>
      </section>
      <section>
        <h2>7. Transferência internacional</h2>
        <p>
          Alguns suboperadores, como o Google, processam dados fora do Brasil, principalmente nos Estados Unidos. Essas transferências se apoiam nas garantias previstas no art. 33 da LGPD, e os
          fornecedores adotam medidas de segurança compatíveis com esta política.
        </p>
      </section>
      <section>
        <h2>8. Segurança</h2>
        <p>
          O acesso é feito por HTTPS e por login sem senha, com link de uso único ou conta Google. Os dados de cada conta ficam isolados no banco, como descrito acima. Nenhum sistema é totalmente imune
          a falhas: se houver um incidente que possa causar dano relevante, comunicaremos você e a ANPD, como a lei exige.
        </p>
      </section>
      <section>
        <h2>9. Por quanto tempo guardamos e o que acontece quando você exclui a conta</h2>
        <ul>
          <li>Seus dados ficam guardados enquanto a conta existir.</li>
          <li>
            Em Minha conta, &quot;Excluir minha conta&quot; fecha o acesso na hora e agenda a exclusão para 7 dias depois. Nesse período você pode voltar atrás. Depois dele, apagamos seus lançamentos, contas, cartões,
            anexos, preferências, nome, e-mail e o seu login no Plannu. Não dá para recuperar.
          </li>
          <li>
            O que fica depois da exclusão: um registro de cada assinatura que você teve (identificadores no Asaas, plano, valor, situação e fim do período pago), por 5 anos, para comprovar cobranças e receitas, como a
            legislação tributária e contábil exige (LGPD, art. 16, I, e art. 7º, II); os eventos de pagamento já tratados, que não têm seu nome nem seu e-mail; e um registro de auditoria de cada exclusão (uma referência
            aleatória, as datas e contagens), que não identifica ninguém.
          </li>
          <li>O Asaas é outro controlador: ele guarda os dados de quem pagou, como nome e CPF, pelo prazo das obrigações dele, e excluir a conta aqui não os apaga lá.</li>
          <li>
            Cópias de segurança podem conter seus dados até a cópia mais antiga ser descartada, por isso a eliminação completa não é imediata nem acontece em todos os lugares ao mesmo tempo. Se uma cópia for restaurada, repetimos
            as exclusões já pedidas.
          </li>
          <li>Excluir a conta no Plannu não apaga a sua conta Google. Um assistente de IA que você conectou perde o acesso quando o token dele vence, em no máximo 5 minutos.</li>
          <li>Registros de acesso ficam pelo prazo do Marco Civil da Internet.</li>
        </ul>
      </section>
      <section>
        <h2>10. Seus direitos</h2>
        <p>Pela LGPD (art. 18), você pode, a qualquer momento:</p>
        <ul>
          <li>confirmar se tratamos seus dados e acessá-los;</li>
          <li>corrigir dados incompletos ou desatualizados;</li>
          <li>pedir a portabilidade: em Minha conta, &quot;Exportar meus dados&quot; gera um arquivo ZIP com tudo, anexos incluídos;</li>
          <li>pedir a eliminação: em Minha conta, &quot;Excluir minha conta&quot; agenda a exclusão para 7 dias depois, e a eliminação dos dados também pode ser pedida por e-mail;</li>
          <li>saber com quem compartilhamos, revogar consentimentos e se opor a tratamentos;</li>
          <li>reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</li>
        </ul>
        <p>Para os pedidos, fale conosco {reach(company.emailEncarregado)}. Respondemos em até 15 dias.</p>
      </section>
      <section>
        <h2>11. Cookies</h2>
        <p>Usamos apenas cookies essenciais: os da sessão de login e o de segurança do formulário, além de preferências como o tema (claro ou escuro) e o aviso de assinatura vencida. Não usamos cookies de rastreamento.</p>
      </section>
      <section>
        <h2>12. Contato e mudanças</h2>
        <p>
          {contactsLine(company)} Mudanças relevantes nesta política serão avisadas no aplicativo ou por e-mail.
        </p>
      </section>
    </LegalDocument>
  );
}
