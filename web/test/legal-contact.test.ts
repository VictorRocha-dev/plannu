import { describe, expect, it } from "vitest";
import { contactsLine, reach } from "@/config/legal";

describe("how the legal texts say to reach us", () => {
  it("points to the site's channels while no address is set, never showing a placeholder", () => {
    for (const empty of ["", "  ", "{{EMAIL_CONTATO}}"]) {
      expect(reach(empty), empty).toBe("pelos canais de contato informados no site");
      expect(reach(empty)).not.toContain("{{");
    }
    expect(contactsLine({ emailContato: "{{EMAIL_CONTATO}}", emailEncarregado: "", telefone: "" })).toBe("Suporte e encarregado de dados: pelos canais de contato informados no site.");
  });

  it("shows the address when it is set", () => {
    expect(reach("contato@plannu.example")).toBe("por e-mail, em contato@plannu.example");
    expect(contactsLine({ emailContato: "contato@plannu.example", emailEncarregado: "dpo@plannu.example", telefone: "+55 11 90000-0000" })).toBe("Suporte: contato@plannu.example. Telefone: +55 11 90000-0000. Encarregado de dados: dpo@plannu.example.");
  });

  it("shows only the one that is set", () => {
    expect(contactsLine({ emailContato: "contato@plannu.example", emailEncarregado: "", telefone: "" })).toBe("Suporte: contato@plannu.example.");
  });
});
