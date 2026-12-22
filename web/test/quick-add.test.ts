import { describe, expect, it } from "vitest";
import { nextWeekday, parseQuickAdd } from "@/domain/quick-add";

// A Saturday.
const today = "2026-12-12";
const parse = (text: string, on = today) => {
  const r = parseQuickAdd(text, on);
  if (!r.ok) throw new Error(r.error);
  const { title, date, time } = r.value;
  return [title, date, time];
};

describe("parseQuickAdd", () => {
  it.each([
    ["Dentista sexta 14h", "Dentista", "2026-12-18", "14:00"],
    ["Reunião amanhã às 9", "Reunião", "2026-12-13", "09:00"],
    ["Reunião AMANHÃ ÀS 9", "Reunião", "2026-12-13", "09:00"],
  ])("reads the placeholder examples: %s", (text, title, date, time) => {
    expect(parse(text)).toEqual([title, date, time]);
  });

  it.each([
    ["Mercado hoje", "Mercado", "2026-12-12"],
    ["Mercado amanha", "Mercado", "2026-12-13"],
    ["Mercado depois de amanhã", "Mercado", "2026-12-14"],
    ["Mercado", "Mercado", "2026-12-12"],
    ["Aula segunda-feira", "Aula", "2026-12-14"],
    ["Aula na terça", "Aula", "2026-12-15"],
    ["Aula terca feira", "Aula", "2026-12-15"],
    ["Aula próxima quarta", "Aula", "2026-12-16"],
    ["Aula quinta que vem", "Aula", "2026-12-17"],
    ["Aula domingo", "Aula", "2026-12-13"],
    ["sexta dentista", "dentista", "2026-12-18"],
    ["Viagem 25/12", "Viagem", "2026-12-25"],
    ["Viagem 05/01", "Viagem", "2027-01-05"],
    ["Viagem dia 3/2/27", "Viagem", "2027-02-03"],
    ["Viagem em 10/11/2026", "Viagem", "2026-11-10"],
    ["Aluguel dia 20", "Aluguel", "2026-12-20"],
    ["Aluguel dia 12", "Aluguel", "2026-12-12"],
    ["Aluguel dia 5", "Aluguel", "2027-01-05"],
    ["Festa 20 de janeiro", "Festa", "2027-01-20"],
    ["Festa dia 1 de março de 2028", "Festa", "2028-03-01"],
  ])("finds the day: %s", (text, title, date) => {
    expect(parse(text)).toEqual([title, date, "09:00"]);
  });

  it("takes a weekday said on that same weekday as the next one", () => {
    expect(parse("Feira sábado")).toEqual(["Feira", "2026-12-19", "09:00"]);
    expect(nextWeekday("2026-12-14", 1)).toBe("2026-12-21");
  });

  it("skips months without the day", () => {
    expect(parse("Fechamento dia 31", "2027-02-01")[1]).toBe("2027-03-31");
    expect(parse("Aniversário 29/02")[1]).toBe("2028-02-29");
  });

  it.each([
    ["Café 14h30", "14:30"],
    ["Café às 14h30", "14:30"],
    ["Café 9:15", "09:15"],
    ["Café às 9:15h", "09:15"],
    ["Café 8hs", "08:00"],
    ["Café 10 horas", "10:00"],
    ["Café as 9", "09:00"],
    ["Café às 7 e meia", "07:30"],
    ["Café às 3 da tarde", "15:00"],
    ["Café 8h da noite", "20:00"],
    ["Café às 7 da manhã", "07:00"],
    ["Café ao meio-dia", "12:00"],
    ["Café 0h", "00:00"],
  ])("finds the time: %s", (text, time) => {
    expect(parse(text)).toEqual(["Café", today, time]);
  });

  it("accepts any order and keeps the rest as the title", () => {
    expect(parse("amanhã às 15h Reunião com o João")).toEqual(["Reunião com o João", "2026-12-13", "15:00"]);
    expect(parse("às 8 amanhã levar o carro")).toEqual(["levar o carro", "2026-12-13", "08:00"]);
    expect(parse("as 10 sexta corte de cabelo")).toEqual(["corte de cabelo", "2026-12-18", "10:00"]);
    expect(parse("Dentista, sexta, 14h")).toEqual(["Dentista", "2026-12-18", "14:00"]);
    expect(parse("Buscar Ana 18h no dia 20")).toEqual(["Buscar Ana", "2026-12-20", "18:00"]);
  });

  it("does not eat words and numbers that are not dates or times", () => {
    expect(parse("Pedir segunda via do boleto")).toEqual(["Pedir segunda via do boleto", today, "09:00"]);
    expect(parse("Comprar 3 presentes amanhã")).toEqual(["Comprar 3 presentes", "2026-12-13", "09:00"]);
    expect(parse("Entregar as 9 caixas amanhã")).toEqual(["Entregar as 9 caixas", "2026-12-13", "09:00"]);
    expect(parse("Plantão 48h")).toEqual(["Plantão 48h", today, "09:00"]);
    expect(parse("Curso 4h sexta às 14h")).toEqual(["Curso 4h", "2026-12-18", "14:00"]);
    expect(parse("Festa do dia das crianças")).toEqual(["Festa do dia das crianças", today, "09:00"]);
  });

  it("makes a weekly series out of toda/todo", () => {
    expect(parseQuickAdd("Pilates toda sexta 18h", today)).toEqual({ ok: true, value: { title: "Pilates", date: "2026-12-18", time: "18:00", repeat: "weekly" } });
    expect(parseQuickAdd("Feira todo sábado", today)).toEqual({ ok: true, value: { title: "Feira", date: today, time: "09:00", repeat: "weekly" } });
    expect(parseQuickAdd("Dentista sexta", today)).toMatchObject({ value: { repeat: "none" } });
  });

  it("rejects days that do not exist instead of guessing", () => {
    expect(parseQuickAdd("Viagem 31/02", today)).toEqual({ ok: false, error: 'Data inválida: "31/02".' });
    for (const text of ["Viagem 10/13", "Viagem dia 45", "Viagem 29/02/2027"]) expect(parseQuickAdd(text, today).ok).toBe(false);
  });

  it("asks for a title", () => {
    for (const text of ["", "   ", "amanhã às 9", "sexta 14h"]) expect(parseQuickAdd(text, today)).toEqual({ ok: false, error: "Escreva o que é o compromisso." });
  });
});
