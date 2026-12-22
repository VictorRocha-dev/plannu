import type { Metadata } from "next";
import { legalEntity } from "@/config/legal";
import { LegalDocument } from "@/features/legal/LegalDocument";

export const metadata: Metadata = { title: "Política de privacidade" };

export default function PrivacyPage() {
  const company = legalEntity();
  return (
    <LegalDocument title="Política de privacidade">
      <section>
        <h2>1. Controlador e encarregado</h2>
        <p>
          O controlador dos dados pessoais tratados no Plannu é {company.razaoSocial}, CNPJ {company.cnpj}. O encarregado pelo tratamento de dados pessoais (DPO) pode ser contatado em{" "}
          {company.emailEncarregado}. Esta política segue a Lei Geral de Proteção de Dados (Lei nº 13.709/2018, LGPD).
        </p>
      </section>
      <section>
        <h2>2. Dados que tratamos</h2>
        <ul>
          <li>Cadastro: nome, e-mail e, se você entrar com Google, a foto do perfil.</li>
          <li>Dados financeiros que você registra ou importa: contas, cartões, lançamentos, categorias, tags, orçamento, reserva, investimentos, compromissos e arquivos anexados (comprovantes, notas).</li>
          <li>Assinatura: situação do plano, datas e identificadores do pagamento no processador (Asaas). Não guardamos o número do seu cartão.</li>
          <li>Dados técnicos: registros de acesso (data, hora e endereço IP), mantidos pelo prazo do Marco Civil da Internet, e cookies essenciais de sessão.</li>
        </ul>
      </section>
      <section>
        <h2>3. Para que usamos</h2>
        <ul>
          <li>Prestar o serviço que você contratou: guardar, calcular e mostrar suas finanças (execução de contrato, art. 7º, V).</li>
          <li>Autenticar seu acesso e proteger a conta contra uso indevido (execução de contrato e legítimo interesse, art. 7º, IX).</li>
          <li>Cobrar a assinatura e emitir documentos fiscais (execução de contrato e obrigação legal, art. 7º, II).</li>
          <li>Enviar mensagens sobre a conta, como o link de acesso e avisos de cobrança. Não enviamos publicidade sem o seu consentimento.</li>
        </ul>
        <p>Não vendemos seus dados e não os usamos para publicidade de terceiros.</p>
      </section>
      <section>
        <h2>4. Com quem compartilhamos (suboperadores)</h2>
        <ul>
          <li>Vercel Inc. (EUA): hospedagem do aplicativo.</li>
          <li>Turso / ChiselStrike Inc. (EUA): bancos de dados, um por usuário.</li>
          <li>Google LLC (EUA): login com Google, quando você escolhe essa opção.</li>
          <li>Provedor de e-mail (SMTP): envio dos e-mails com link de acesso.</li>
          <li>Asaas Gestão Financeira S.A. (Brasil): processamento dos pagamentos da assinatura.</li>
        </ul>
        <p>Também podemos compartilhar dados quando a lei ou uma autoridade competente exigir.</p>
      </section>
      <section>
        <h2>5. Transferência internacional</h2>
        <p>
          Alguns suboperadores armazenam ou processam dados fora do Brasil, principalmente nos Estados Unidos. Essas transferências se apoiam em cláusulas contratuais e nas garantias previstas no art. 33 da
          LGPD, e os fornecedores adotam medidas de segurança compatíveis com esta política.
        </p>
      </section>
      <section>
        <h2>6. Segurança</h2>
        <p>
          Os dados de cada usuário ficam em um banco separado, com acesso criptografado (HTTPS) e cópias de segurança. O acesso interno é restrito ao necessário para operar e dar suporte ao serviço.
        </p>
      </section>
      <section>
        <h2>7. Por quanto tempo guardamos</h2>
        <ul>
          <li>Enquanto a conta existir. Ao excluir a conta, o seu banco de dados e as cópias locais dele são apagados na hora; cópias de segurança do provedor expiram no ciclo dele.</li>
          <li>Guardamos o e-mail de uma conta excluída para evitar o uso repetido do teste grátis e para cumprir obrigações legais.</li>
          <li>Dados de cobrança e fiscais pelo prazo exigido pela legislação tributária; registros de acesso por 6 meses (Marco Civil da Internet).</li>
          <li>Contas em teste não assinadas e sem uso podem ser excluídas depois de um período, com aviso prévio por e-mail.</li>
        </ul>
      </section>
      <section>
        <h2>8. Seus direitos</h2>
        <p>Pela LGPD (art. 18), você pode, a qualquer momento:</p>
        <ul>
          <li>confirmar se tratamos seus dados e acessá-los;</li>
          <li>corrigir dados incompletos ou desatualizados;</li>
          <li>pedir a portabilidade: em Minha conta, &quot;Exportar meus dados&quot; gera um arquivo com tudo;</li>
          <li>pedir a eliminação: em Minha conta, &quot;Excluir minha conta&quot;;</li>
          <li>saber com quem compartilhamos, revogar consentimentos e se opor a tratamentos;</li>
          <li>reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</li>
        </ul>
        <p>Para os demais pedidos, escreva para {company.emailEncarregado}. Respondemos em até 15 dias.</p>
      </section>
      <section>
        <h2>9. Cookies</h2>
        <p>Usamos apenas cookies essenciais: o da sessão de login e o de segurança do formulário. O tema (claro ou escuro) fica guardado no seu navegador. Não usamos cookies de rastreamento.</p>
      </section>
      <section>
        <h2>10. Contato</h2>
        <p>
          Suporte: {company.emailContato}. Encarregado de dados: {company.emailEncarregado}. Mudanças relevantes nesta política serão avisadas no aplicativo ou por e-mail.
        </p>
      </section>
    </LegalDocument>
  );
}
