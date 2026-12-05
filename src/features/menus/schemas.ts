import { z } from "zod";
import { MEAL_SERVICES, RECIPE_TYPES, UNITS, WEEKDAYS } from "./labels";

const MS_PER_DAY = 86_400_000;

export const quantitySchema = z
  .string()
  .trim()
  .min(1, "Informe a quantidade por porção.")
  .transform((value) => value.replace(/\s/g, "").replace(",", "."))
  .refine(
    (value) => /^\d+(\.\d{1,3})?$/.test(value) && Number(value) > 0 && Number(value) <= 999999,
    "Informe uma quantidade maior que zero, com até 3 casas decimais.",
  );

const foodObject = z.object({
  name: z.string().trim().min(2, "Informe o alimento.").max(120, "Nome longo demais."),
  description: z.string().trim().max(200, "Descrição longa demais."),
  quantity: quantitySchema,
  unit: z.enum(UNITS, { error: "Escolha a unidade de medida." }),
});

function withDescription<T extends { name: string; description: string }>(data: T) {
  return { ...data, description: data.description || data.name };
}

export const foodSchema = foodObject.transform(withDescription);

export const mealItemSchema = foodObject
  .extend({ templateId: z.string().trim().min(1) })
  .transform(withDescription);

export const updateMealItemSchema = foodObject.extend({ id: z.string().trim().min(1) }).transform(withDescription);

export const manualComponentSchema = foodObject
  .extend({
    menuId: z.string().trim().min(1),
    day: z.iso.date("Dia inválido."),
    service: z.enum(MEAL_SERVICES, { error: "Escolha o serviço." }),
  })
  .transform(withDescription);

export const updateComponentSchema = foodObject.extend({ id: z.string().trim().min(1) }).transform(withDescription);

const servedAtSchema = z
  .string()
  .trim()
  .refine((value) => value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), "Informe a hora no formato 00:00.");

const durationSchema = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : value))
  .refine((value) => value == null || (/^\d+$/.test(value) && Number(value) <= 1440), "Informe a duração em minutos, até 1440.");

const mealDetailFields = {
  description: z.string().trim().max(160, "Descrição longa demais.").optional().default(""),
  servedAt: servedAtSchema.optional().default(""),
  durationMinutes: durationSchema.optional().default(null),
  audience: z.enum(["PATIENT", "PROFESSIONAL"]).optional().default("PATIENT"),
  reportGroup: z.string().trim().max(160, "Grupo longo demais.").optional().default(""),
  organization: z.string().trim().max(120, "Organização longa demais.").optional().default(""),
  facility: z.string().trim().max(120, "Recurso longo demais.").optional().default(""),
};

export const mealTemplateSchema = z.object({
  weekday: z.enum(WEEKDAYS, { error: "Escolha o dia da semana." }),
  service: z.enum(MEAL_SERVICES, { error: "Escolha o serviço." }),
  ...mealDetailFields,
});

export const updateMealDetailsSchema = z.object({
  id: z.string().trim().min(1),
  ...mealDetailFields,
});

export const mealWeekSchema = z.object({
  service: z.enum(MEAL_SERVICES, { error: "Escolha o serviço." }),
});

const menuFields = z.object({
  description: z.string().trim().min(3, "Informe a descrição do cardápio.").max(160, "Descrição longa demais."),
  startsOn: z.iso.date("Informe a data de início."),
  endsOn: z.iso.date("Informe a data de fim."),
  recipeType: z.enum(RECIPE_TYPES, { error: "Escolha o tipo da receita." }),
});

function daySpan(startsOn: string, endsOn: string) {
  const start = Date.parse(`${startsOn}T00:00:00Z`);
  const end = Date.parse(`${endsOn}T00:00:00Z`);
  return Math.round((end - start) / MS_PER_DAY);
}

function periodRefines<T extends { startsOn: string; endsOn: string }>(schema: z.ZodType<T>) {
  return schema
    .refine((data) => data.endsOn >= data.startsOn, {
      path: ["endsOn"],
      message: "A data de fim precisa ser igual ou posterior à de início.",
    })
    .refine((data) => daySpan(data.startsOn, data.endsOn) <= 31, {
      path: ["endsOn"],
      message: "O período pode ter no máximo 31 dias.",
    });
}

export const menuHeaderSchema = periodRefines(menuFields);
export const updateMenuSchema = periodRefines(menuFields.extend({ id: z.string().trim().min(1) }));
