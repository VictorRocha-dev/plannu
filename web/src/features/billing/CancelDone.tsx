import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
import { brDate } from "@/domain/dates";
import { DeleteToo } from "./CancelView";
import { ResultScreen } from "./ResultScreen";

/** /assinatura/cancelar once there is nothing left to cancel: until when it works, and the way back. */
export function CancelDone({ until }: { until: string | null }) {
  return (
    <ResultScreen
      scene="goodbye"
      title="Assinatura cancelada"
      text={
        until ? (
          <>
            Não há novas cobranças. Você continua usando tudo até <strong className="num font-semibold whitespace-nowrap text-ink">{brDate(until)}</strong>. Depois, seus dados continuam guardados para você ver e exportar.
          </>
        ) : (
          "Não há novas cobranças. Seus dados continuam guardados para você ver e exportar."
        )
      }
      actions={
        <>
          <Link href="/" className={buttonClasses("primary", "lg")}>
            Voltar para o app
          </Link>
          <Link href="/assinatura" className={buttonClasses("secondary", "lg")}>
            Mudei de ideia, quero assinar
          </Link>
        </>
      }
    >
      <p className="mt-4 text-[15px] font-semibold">Obrigado por ter passado por aqui.</p>
      <DeleteToo />
    </ResultScreen>
  );
}
