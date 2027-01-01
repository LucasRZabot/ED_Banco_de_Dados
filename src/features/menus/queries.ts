import "server-only";
import type { MealService, Weekday } from "@/generated/prisma/enums";
import { requireNutrition } from "@/lib/dal";
import { toDateInputValue } from "@/lib/dates";
import { db } from "@/lib/db";
import { decimalToInput } from "./format";
import { mealLabel, MEAL_SERVICE_LABELS, RECIPE_SERVICES, WEEKDAY_LABELS, WEEKDAYS, weekdaySlug } from "./labels";

function food(row: { id: string; name: string; description: string; quantity: { toString(): string }; unit: string }) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    quantity: decimalToInput(row.quantity),
    unit: row.unit,
  };
}

async function ensureRecipeDays() {
  await db.mealTemplate.createMany({
    data: WEEKDAYS.flatMap((weekday) => RECIPE_SERVICES.map((service) => ({ weekday, service }))),
    skipDuplicates: true,
  });
}

export type RegistryFood = {
  id: string;
  name: string;
  description: string;
  quantity: string;
  unit: string;
};

export type RegistryMeal = {
  id: string;
  code: number;
  weekday: Weekday;
  service: MealService;
  label: string;
  servedAt: string;
  durationMinutes: number | null;
  forPatients: boolean;
  forProfessionals: boolean;
  reportGroup: string;
  organization: string;
  facility: string;
  items: RegistryFood[];
};

/** Refeições ativas no formato da lista: uma linha por dia e serviço. */
export async function listMealRegistry(): Promise<RegistryMeal[]> {
  await requireNutrition();
  await ensureRecipeDays();
  const rows = await db.mealTemplate.findMany({
    where: { service: { in: [...RECIPE_SERVICES] }, active: true },
    orderBy: [{ code: "asc" }],
    include: { items: { orderBy: [{ position: "asc" }, { name: "asc" }] } },
  });
  const weekdayOrder = new Map(WEEKDAYS.map((weekday, index) => [weekday, index]));
  return rows
    .map((row) => ({
      id: row.id,
      code: row.code,
      weekday: row.weekday,
      service: row.service,
      label: row.description.trim() || mealLabel(row.service, row.weekday).replace(" · ", " "),
      servedAt: row.servedAt,
      durationMinutes: row.durationMinutes,
      forPatients: row.forPatients,
      forProfessionals: row.forProfessionals,
      reportGroup: row.reportGroup,
      organization: row.organization,
      facility: row.facility,
      items: row.items.map(food),
    }))
    .sort(
      (a, b) =>
        (weekdayOrder.get(a.weekday) ?? 0) - (weekdayOrder.get(b.weekday) ?? 0) ||
        RECIPE_SERVICES.indexOf(a.service as (typeof RECIPE_SERVICES)[number]) -
          RECIPE_SERVICES.indexOf(b.service as (typeof RECIPE_SERVICES)[number]),
    );
}

/** Os sete dias da semana, cada um com café da manhã, almoço, jantar e ceia. */
export async function listRecipeDays() {
  await requireNutrition();
  await ensureRecipeDays();
  const rows = await db.mealTemplate.findMany({
    where: { service: { in: [...RECIPE_SERVICES] } },
    include: { _count: { select: { items: true } } },
  });
  return WEEKDAYS.map((weekday) => ({
    weekday,
    slug: weekdaySlug(weekday),
    label: WEEKDAY_LABELS[weekday],
    services: RECIPE_SERVICES.map((service) => {
      const row = rows.find((item) => item.weekday === weekday && item.service === service);
      return {
        service,
        label: MEAL_SERVICE_LABELS[service],
        templateId: row?.id ?? "",
        itemCount: row?._count.items ?? 0,
      };
    }),
  }));
}

export async function getRecipeDay(weekday: Weekday) {
  await requireNutrition();
  await ensureRecipeDays();
  const rows = await db.mealTemplate.findMany({
    where: { weekday, service: { in: [...RECIPE_SERVICES] } },
    include: { items: { orderBy: [{ position: "asc" }, { name: "asc" }] } },
  });
  return {
    weekday,
    slug: weekdaySlug(weekday),
    label: WEEKDAY_LABELS[weekday],
    services: RECIPE_SERVICES.map((service) => {
      const row = rows.find((item) => item.service === service);
      return {
        service,
        label: MEAL_SERVICE_LABELS[service],
        templateId: row?.id ?? "",
        items: (row?.items ?? []).map(food),
      };
    }),
  };
}

export async function listMealTemplates() {
  await requireNutrition();
  const rows = await db.mealTemplate.findMany({
    orderBy: [{ active: "desc" }, { service: "asc" }, { weekday: "asc" }],
    include: { _count: { select: { items: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    weekday: row.weekday,
    service: row.service,
    active: row.active,
    itemCount: row._count.items,
    label: mealLabel(row.service, row.weekday),
  }));
}

export async function getMealTemplate(id: string) {
  await requireNutrition();
  const row = await db.mealTemplate.findUnique({
    where: { id },
    include: { items: { orderBy: [{ position: "asc" }, { name: "asc" }] } },
  });
  if (!row) return null;
  return {
    id: row.id,
    weekday: row.weekday,
    service: row.service,
    active: row.active,
    label: mealLabel(row.service, row.weekday),
    items: row.items.map(food),
  };
}

/** Todos os alimentos cadastrados naquele serviço, por exemplo todos os itens do almoço. */
export async function listFoodsForService(service: MealService) {
  await requireNutrition();
  const rows = await db.mealItem.findMany({
    where: { template: { service, active: true } },
    orderBy: [{ name: "asc" }, { template: { weekday: "asc" } }],
    include: { template: { select: { weekday: true } } },
  });
  return rows.map((row) => ({
    ...food(row),
    origin: WEEKDAY_LABELS[row.template.weekday],
  }));
}

export async function listMenus() {
  await requireNutrition();
  const rows = await db.menu.findMany({
    orderBy: [{ startsOn: "desc" }, { description: "asc" }],
    include: { _count: { select: { components: true } }, createdBy: { select: { name: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    description: row.description,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    recipeType: row.recipeType,
    componentCount: row._count.components,
    createdByName: row.createdBy.name,
  }));
}

export async function getMenu(id: string) {
  await requireNutrition();
  const row = await db.menu.findUnique({
    where: { id },
    include: {
      components: { orderBy: [{ position: "asc" }, { name: "asc" }] },
      createdBy: { select: { name: true } },
    },
  });
  if (!row) return null;
  return {
    id: row.id,
    description: row.description,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    recipeType: row.recipeType,
    createdByName: row.createdBy.name,
    components: row.components.map((component) => ({
      ...food(component),
      sourceItemId: component.sourceItemId,
      weekday: component.weekday,
      service: component.service,
      servedOn: toDateInputValue(component.servedOn),
    })),
  };
}
