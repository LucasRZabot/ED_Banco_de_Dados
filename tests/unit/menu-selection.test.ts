import { describe, expect, it } from "vitest";
import { decimalToInput } from "@/features/menus/format";
import { menuHeaderSchema, quantitySchema } from "@/features/menus/schemas";
import { weekdayFromSlug, weekdaySlug } from "@/features/menus/labels";
import { filterCatalog, periodDays, weekdayDates, weekdayOfDate, withIncludedFlag } from "@/features/menus/selection";
import { parseDateOnly } from "@/lib/dates";

describe("seleção do cardápio", () => {
  it("mantém a lista do almoço e marca o que já entrou no dia", () => {
    const catalog = [
      { id: "arroz", name: "Arroz" },
      { id: "feijao", name: "Feijão" },
    ];
    const marked = withIncludedFlag(catalog, new Set(["arroz"]));
    expect(marked.map((item) => item.name)).toEqual(["Arroz", "Feijão"]);
    expect(marked.find((item) => item.id === "arroz")?.included).toBe(true);
    expect(marked.find((item) => item.id === "feijao")?.included).toBe(false);
  });

  it("pesquisa o alimento sem acento e mantém o restante da lista de fora", () => {
    const catalog = [
      { id: "1", name: "Feijão", description: "Carioca", origin: "Segunda-feira" },
      { id: "2", name: "Arroz", description: "Integral", origin: "Segunda-feira" },
      { id: "3", name: "Purê de batata", description: "Creme", origin: "Terça-feira" },
    ];
    expect(filterCatalog(catalog, "").map((item) => item.id)).toEqual(["1", "2", "3"]);
    expect(filterCatalog(catalog, "feijao").map((item) => item.id)).toEqual(["1"]);
    expect(filterCatalog(catalog, "terca").map((item) => item.id)).toEqual(["3"]);
    expect(filterCatalog(catalog, "xyz")).toEqual([]);
  });

  it("reconhece o dia da semana pelo endereço da refeição", () => {
    expect(weekdayFromSlug("segunda")).toBe("MONDAY");
    expect(weekdayFromSlug("domingo")).toBe("SUNDAY");
    expect(weekdayFromSlug("almoco")).toBeNull();
    expect(weekdaySlug("WEDNESDAY")).toBe("quarta");
  });

  it("separa os dias do período", () => {
    const days = periodDays(parseDateOnly("2026-12-07"), parseDateOnly("2026-12-09"));
    expect(days.map((date) => date.toISOString().slice(0, 10))).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
    expect(weekdayOfDate(parseDateOnly("2026-12-07"))).toBe("MONDAY");
  });

  it("lista as segundas-feiras dentro do período", () => {
    const dates = weekdayDates(parseDateOnly("2026-12-01"), parseDateOnly("2026-12-14"), "MONDAY");
    expect(dates.map((date) => date.toISOString().slice(0, 10))).toEqual(["2026-12-07", "2026-12-14"]);
  });

  it("aceita a semana e recusa período invertido ou maior que 31 dias", () => {
    expect(
      menuHeaderSchema.safeParse({
        description: "Cardápio da obstetrícia",
        startsOn: "2026-12-01",
        endsOn: "2026-12-07",
        recipeType: "STANDARD",
      }).success,
    ).toBe(true);

    const inverted = menuHeaderSchema.safeParse({
      description: "Cardápio da obstetrícia",
      startsOn: "2026-12-07",
      endsOn: "2026-12-01",
      recipeType: "STANDARD",
    });
    expect(inverted.success).toBe(false);

    const long = menuHeaderSchema.safeParse({
      description: "Cardápio da obstetrícia",
      startsOn: "2026-12-01",
      endsOn: "2027-01-15",
      recipeType: "STANDARD",
    });
    expect(long.success).toBe(false);
  });

  it("aceita quantidade com vírgula", () => {
    const parsed = quantitySchema.safeParse("1,5");
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toBe("1.5");
    expect(quantitySchema.safeParse("0").success).toBe(false);
    expect(decimalToInput({ toString: () => "2.500" })).toBe("2.5");
    expect(decimalToInput({ toString: () => "3.000" })).toBe("3");
  });
});
