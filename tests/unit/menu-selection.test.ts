import { describe, expect, it } from "vitest";
import { decimalToInput } from "@/features/menus/format";
import { menuHeaderSchema, quantitySchema } from "@/features/menus/schemas";
import { availableCatalogItems, weekdayDates } from "@/features/menus/selection";
import { parseDateOnly } from "@/lib/dates";

describe("seleção do cardápio", () => {
  it("esconde o alimento que já foi transferido", () => {
    const catalog = [
      { id: "arroz", name: "Arroz" },
      { id: "feijao", name: "Feijão" },
    ];
    const available = availableCatalogItems(catalog, new Set(["arroz"]));
    expect(available.map((item) => item.id)).toEqual(["feijao"]);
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
