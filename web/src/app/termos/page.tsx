import type { Metadata } from "next";
import Link from "next/link";
import { legalEntity, reach } from "@/config/legal";
import { publicMetadata } from "@/features/landing/metadata";
import { LegalDocument } from "@/features/legal/LegalDocument";
import { PLANS } from "@/features/billing/pricing";
import { formatBRL } from "@/domain/money";

export const metadata: Metadata = publicMetadata({ title: "Termos de uso", description: "As regras de uso do Plannu hospedado: assinatura, cancelamento, dados e responsabilidades. Quem hospeda o próprio Plannu não precisa destes termos.", path: "/termos" });

export default function TermsPage() {
  const company = legalEntity();
  const price = formatBRL(PLANS.monthly.chargeCents);
  return (
    <LegalDocument title="Termos de uso">
      <section>
        <h2>1. Quem somos</h2>
        <p>
          O Plannu é um serviço de organização de finanças pessoais, oferecido por {company.razaoSocial}, inscrita no CNPJ sob o nº {company.cnpj} (&quot;nós&quot;). Estes termos valem para quem usa o
          Plannu no nosso servidor (&quot;versão hospedada&quot;). Ao criar uma conta, você (&quot;usuário&quot;) aceita estes Termos de uso e a <Link href="/privacidade">Política de privacidade</Link>.
        </p>
      </section>
      <section>
        <h2>2. O que o serviço faz</h2>
        <p>
          O Plannu permite registrar contas, cartões, lançamentos, faturas, orçamento, reserva de emergência, investimentos, compromissos e anexos, e ver relatórios sobre eles. As informações são
          digitadas ou importadas por você, de extratos OFX e CSV e de notas da B3. O Plannu não movimenta dinheiro, não se conecta sozinho ao seu banco e não faz recomendação de investimento:
          cotações e índices são informativos e podem ter atraso ou erro.
        </p>
      </section>
      <section>
        <h2>3. Conta e acesso</h2>
        <ul>
          <li>
            O acesso é feito com a sua conta Google ou por um link enviado ao seu e-mail, por meio do nosso serviço de login (Keycloak). Não há senha. Cada link vale uma vez e expira em 24 horas. Você é
            responsável por manter o acesso ao seu e-mail e à sua conta Google seguros.
          </li>
          <li>Cada conta é pessoal. Os dados de cada conta ficam isolados dos de outras contas no banco de dados (Postgres), e uma conta não consegue ler os dados de outra.</li>
          <li>Você deve ter 18 anos ou mais, ou estar autorizado pelo seu responsável legal.</li>
        </ul>
      </section>
      <section>
        <h2>4. Plano e pagamento</h2>
        <ul>
          <li>Para usar o Plannu no nosso servidor, é preciso assinar. Quem quiser conhecer antes pode ver a demonstração, que usa dados de exemplo.</li>
          <li>
            O uso é mediante assinatura mensal de {price}, uma ajuda de custo que paga o servidor. A cobrança é recorrente e feita pelo nosso processador de pagamentos
            (Asaas), por Pix, boleto ou cartão de crédito. O preço vigente está na página <Link href="/precos">Preços</Link>.
          </li>
          <li>Sem assinatura ativa, a conta passa a funcionar em modo somente leitura: você continua vendo e exportando seus dados, mas não pode alterá-los.</li>
          <li>Os dados de quem deixou de assinar têm a mesma proteção dos dados de quem assina. O que muda é a possibilidade de editar, não a segurança nem a privacidade.</li>
        </ul>
      </section>
      <section>
        <h2>5. Cancelamento e reembolso</h2>
        <ul>
          <li>Você pode cancelar a assinatura a qualquer momento na página Assinatura. O acesso completo continua até o fim do período já pago, e não há nova cobrança.</li>
          <li>
            Direito de arrependimento: na primeira contratação, você pode desistir em até 7 (sete) dias da data do pagamento e receber de volta o valor pago, integralmente, nos termos do art. 49 do Código
            de Defesa do Consumidor. Para isso, fale conosco {reach(company.emailContato)}.
          </li>
          <li>Fora desse prazo, os valores de períodos já iniciados não são reembolsados, salvo falha do serviço atribuível a nós ou o que a lei determinar.</li>
        </ul>
      </section>
      <section>
        <h2>6. Código aberto e hospedagem por conta própria</h2>
        <ul>
          <li>O código do Plannu é aberto, sob a licença de código aberto que acompanha o código no repositório. Essa licença é que define o que você pode fazer com o código.</li>
          <li>Qualquer pessoa pode hospedar o Plannu no próprio servidor, sem assinatura e sem nos pagar. Estes termos de uso e a assinatura valem apenas para a versão hospedada por nós.</li>
          <li>
            Quem hospeda por conta própria é quem responde pelos dados que guarda: instalação, atualizações, segurança, cópias de segurança e cumprimento da LGPD. Nós não temos acesso a esse servidor nem
            aos dados que estão nele, e não prestamos suporte a ele.
          </li>
        </ul>
      </section>
      <section>
        <h2>7. Uso adequado</h2>
        <p>Você se compromete a não usar o serviço para fins ilícitos, não tentar acessar dados de outras pessoas, não sobrecarregar ou atacar o sistema e não enviar arquivos com conteúdo malicioso.</p>
      </section>
      <section>
        <h2>8. Seus dados, anexos, exportação e exclusão</h2>
        <ul>
          <li>Os dados que você registra são seus.</li>
          <li>Você pode anexar comprovantes e notas aos lançamentos (até 10 MB por arquivo). Eles ficam guardados junto com os seus dados e só você os acessa.</li>
          <li>Em Minha conta, &quot;Exportar meus dados&quot; baixa um arquivo ZIP com todas as suas informações e os anexos. Em Configurações, você também exporta os lançamentos em CSV.</li>
          <li>
            Em Minha conta, &quot;Excluir minha conta&quot; fecha o seu acesso na hora, cancela a assinatura e agenda a exclusão dos seus dados para 7 dias depois. Nesse período você pode voltar atrás e tudo continua como estava
            (a assinatura cancelada não volta sozinha: o que você já pagou vale até o fim do período e você assina de novo quando quiser). Passados os 7 dias, os dados são apagados e não há como recuperá-los. Baixe uma
            cópia antes, se quiser guardá-los: a exportação continua disponível durante a espera.
          </li>
          <li>
            Você também pode pedir a eliminação dos seus dados falando conosco {reach(company.emailEncarregado)}, e respondemos em até 15 dias. A conta do dono do serviço e a conta de demonstração não podem ser excluídas por
            esse caminho.
          </li>
          <li>O que continua guardado depois da exclusão, e por quanto tempo, está descrito na <Link href="/privacidade">Política de privacidade</Link>.</li>
          <li>Mandamos e-mails sobre a conta: boas-vindas, exclusão agendada, conta restaurada e conta excluída.</li>
          <li>O tratamento de dados pessoais segue a <Link href="/privacidade">Política de privacidade</Link>.</li>
        </ul>
      </section>
      <section>
        <h2>9. Conexão com assistentes de IA</h2>
        <p>
          Se você quiser, pode conectar o Plannu ao seu assistente de IA por meio do protocolo MCP, em Configurações. Essa conexão é opcional e só existe se você a fizer. Ao conectar, você autoriza o
          assistente a acessar os dados da sua conta pelo conector. O que o assistente (e a empresa que o oferece) faz com as informações que recebe é regido pelas regras dele, não pelas nossas.
          Conectar o Belvo ou qualquer outro serviço de Open Finance ao seu assistente é uma escolha sua, entre você e esse serviço. Você pode desconectar quando quiser, removendo o conector no assistente.
        </p>
      </section>
      <section>
        <h2>10. Disponibilidade e responsabilidade</h2>
        <p>
          Trabalhamos para manter o serviço disponível e os dados íntegros, mas ele pode ter interrupções para manutenção ou por falhas de terceiros. Recomendamos que você exporte seus dados de tempos em
          tempos. O Plannu é uma ferramenta de organização: as decisões financeiras são suas. Nossa responsabilidade se limita ao previsto na legislação aplicável, inclusive no Código de Defesa do
          Consumidor.
        </p>
      </section>
      <section>
        <h2>11. Encerramento</h2>
        <p>
          Podemos suspender contas que violem estes termos, com aviso prévio sempre que possível. Você pode encerrar a sua conta quando quiser, como descrito acima.
        </p>
      </section>
      <section>
        <h2>12. Mudanças nestes termos</h2>
        <p>Se estes termos mudarem de forma relevante, avisaremos no aplicativo ou por e-mail, e pediremos um novo aceite quando necessário. A versão em vigor aparece no topo desta página.</p>
      </section>
      <section>
        <h2>13. Contato e foro</h2>
        <p>
          Para dúvidas e solicitações, fale conosco {reach(company.emailContato)}. Fica eleito o foro do domicílio do consumidor para resolver questões relacionadas a estes termos, regidos pelas leis brasileiras.
        </p>
      </section>
    </LegalDocument>
  );
}
