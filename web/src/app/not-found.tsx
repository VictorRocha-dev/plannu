import type { Metadata } from "next";
import Link from "next/link";
import { YelNotice } from "@/components/common/YelNotice";
import { buttonClasses } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Página não encontrada" };

/** A page that does not exist (or a record that is gone): Yel and the way back. */
export default function NotFound() {
  return (
    <YelNotice title="Não encontramos esta página" text="O endereço pode estar errado ou o item pode ter sido removido. Do início, você chega a qualquer lugar.">
      <Link href="/" className={buttonClasses("primary")}>
        Ir para o início
      </Link>
    </YelNotice>
  );
}
