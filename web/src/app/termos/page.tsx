import type { Metadata } from "next";
import Link from "next/link";
import { legalEntity } from "@/config/legal";
import { LegalDocument } from "@/features/legal/LegalDocument";

export const metadata: Metadata = { title: "Termos de uso" };

export default function TermsPage() {
  const company = legalEntity();
  return (
    <LegalDocument title="Termos de uso">
      <section>
        <h2>1. Quem somos</h2>
        <p>
          O Plannu é um serviço on-line de organização de finanças pessoais oferecido por {company.razaoSocial}, inscrita no CNPJ sob o nº {company.cnpj} (&quot;nós&quot;). Ao criar uma conta, você
          (&quot;usuário&quot;) aceita estes Termos de uso e a <Link href="/privacidade">Política de privacidade</Link>.
        </p>
      </section>
      <section>
        <h2>2. O que o serviço faz</h2>
        <p>
          O Plannu permite registrar contas, cartões, lançamentos, faturas, orçamento, reserva de emergência, investimentos e anexos, e ver relatórios sobre eles. As informações são digitadas ou
          importadas por você. O Plannu não movimenta dinheiro, não acessa sua conta bancária e não faz recomendação de investimento: cotações e índices são informativos e podem ter atraso ou erro.
        </p>
      </section>
      <section>
        <h2>3. Conta e acesso</h2>
        <ul>
          <li>O acesso é feito com sua conta Google ou por um link enviado ao seu e-mail. Você é responsável por manter o acesso ao seu e-mail seguro.</li>
          <li>Cada conta é pessoal. Seus dados ficam em um banco de dados separado do de outros usuários.</li>
          <li>Você deve ter 18 anos ou mais, ou estar autorizado pelo seu responsável legal.</li>
        </ul>
      </section>
      <section>
        <h2>4. Plano, teste grátis e pagamento</h2>
        <ul>
          <li>Novas contas têm 7 dias de teste grátis, com todas as funções. Não pedimos cartão para começar o teste.</li>
          <li>Depois do teste, o uso continua mediante assinatura mensal ou anual, cobrada de forma recorrente pelo nosso processador de pagamentos (Asaas). Os preços estão na página de preços.</li>
          <li>Sem assinatura ativa, a conta passa a funcionar em modo somente leitura: você continua vendo e exportando seus dados, mas não pode alterá-los.</li>
        </ul>
      </section>
      <section>
        <h2>5. Cancelamento e reembolso</h2>
        <ul>
          <li>Você pode cancelar a assinatura a qualquer momento na página Assinatura. O acesso completo continua até o fim do período já pago, e não há nova cobrança.</li>
          <li>
            Direito de arrependimento: na primeira contratação, você pode desistir em até 7 (sete) dias da data do pagamento e receber de volta o valor pago, integralmente, nos termos do art. 49 do Código
            de Defesa do Consumidor. Para isso, escreva para {company.emailContato}.
          </li>
          <li>Fora desse prazo, os valores de períodos já iniciados não são reembolsados, salvo falha do serviço atribuível a nós ou o que a lei determinar.</li>
        </ul>
      </section>
      <section>
        <h2>6. Uso adequado</h2>
        <p>Você se compromete a não usar o serviço para fins ilícitos, não tentar acessar dados de outras pessoas, não sobrecarregar ou atacar o sistema e não enviar arquivos com conteúdo malicioso.</p>
      </section>
      <section>
        <h2>7. Seus dados</h2>
        <p>
          Os dados que você registra são seus. Você pode exportá-los a qualquer momento (em Minha conta) e excluir sua conta, o que apaga o seu banco de dados. O tratamento de dados pessoais segue a{" "}
          <Link href="/privacidade">Política de privacidade</Link>.
        </p>
      </section>
      <section>
        <h2>8. Disponibilidade e responsabilidade</h2>
        <p>
          Trabalhamos para manter o serviço disponível e os dados íntegros, com cópias de segurança, mas ele pode ter interrupções para manutenção ou por falhas de terceiros. O Plannu é uma ferramenta de
          organização: as decisões financeiras são suas. Nossa responsabilidade se limita ao previsto na legislação aplicável, inclusive no Código de Defesa do Consumidor.
        </p>
      </section>
      <section>
        <h2>9. Encerramento</h2>
        <p>Podemos suspender contas que violem estes termos, com aviso prévio sempre que possível. Contas em teste não assinadas podem ser excluídas após um período sem uso, com aviso por e-mail.</p>
      </section>
      <section>
        <h2>10. Mudanças nestes termos</h2>
        <p>Se estes termos mudarem de forma relevante, avisaremos no aplicativo ou por e-mail, e pediremos um novo aceite quando necessário.</p>
      </section>
      <section>
        <h2>11. Contato e foro</h2>
        <p>
          Dúvidas e solicitações: {company.emailContato}. Fica eleito o foro do domicílio do consumidor para resolver questões relacionadas a estes termos, regidos pelas leis brasileiras.
        </p>
      </section>
    </LegalDocument>
  );
}
