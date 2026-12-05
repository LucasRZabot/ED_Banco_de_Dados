import type { MealService, RecipeType, Weekday } from "@/generated/prisma/enums";

export const WEEKDAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
export const MEAL_SERVICES = ["BREAKFAST", "LUNCH", "SNACK", "DINNER", "SUPPER"] as const;
export const RECIPE_TYPES = ["STANDARD", "SOFT", "PUREED", "LIQUID", "LOW_SODIUM", "DIABETES", "ENTERAL"] as const;
export const UNITS = ["KG", "G", "MG", "L", "ML", "UN"] as const;
export type Unit = (typeof UNITS)[number];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  MONDAY: "Segunda-feira",
  TUESDAY: "Terça-feira",
  WEDNESDAY: "Quarta-feira",
  THURSDAY: "Quinta-feira",
  FRIDAY: "Sexta-feira",
  SATURDAY: "Sábado",
  SUNDAY: "Domingo",
};

/** `Date#getUTCDay`: 0 = domingo. */
export const WEEKDAY_UTC_DAY: Record<Weekday, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

export const MEAL_SERVICE_LABELS: Record<MealService, string> = {
  BREAKFAST: "Café da manhã",
  LUNCH: "Almoço",
  SNACK: "Lanche",
  DINNER: "Jantar",
  SUPPER: "Ceia",
};

/** Refeições do cadastro do dia: café, almoço, jantar e ceia. */
export const RECIPE_SERVICES = ["BREAKFAST", "LUNCH", "DINNER", "SUPPER"] as const satisfies readonly MealService[];

export const WEEKDAY_SLUGS = {
  segunda: "MONDAY",
  terca: "TUESDAY",
  quarta: "WEDNESDAY",
  quinta: "THURSDAY",
  sexta: "FRIDAY",
  sabado: "SATURDAY",
  domingo: "SUNDAY",
} as const;

export function weekdaySlug(weekday: Weekday) {
  const slug = (Object.entries(WEEKDAY_SLUGS) as [string, Weekday][]).find(([, value]) => value === weekday)?.[0];
  return slug ?? "segunda";
}

export function weekdayFromSlug(slug: string): Weekday | null {
  if (slug in WEEKDAY_SLUGS) return WEEKDAY_SLUGS[slug as keyof typeof WEEKDAY_SLUGS];
  return null;
}

export const RECIPE_TYPE_LABELS: Record<RecipeType, string> = {
  STANDARD: "Padrão",
  SOFT: "Branda",
  PUREED: "Pastosa",
  LIQUID: "Líquida",
  LOW_SODIUM: "Hipossódica",
  DIABETES: "Diabetes",
  ENTERAL: "Enteral",
};

export function mealLabel(service: MealService, weekday: Weekday) {
  return `${MEAL_SERVICE_LABELS[service]} · ${WEEKDAY_LABELS[weekday]}`;
}
