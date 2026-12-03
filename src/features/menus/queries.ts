import "server-only";
import type { MealService } from "@/generated/prisma/enums";
import { requireNutrition } from "@/lib/dal";
import { toDateInputValue } from "@/lib/dates";
import { db } from "@/lib/db";
import { decimalToInput } from "./format";
import { mealLabel, WEEKDAY_LABELS } from "./labels";

function food(row: { id: string; name: string; description: string; quantity: { toString(): string }; unit: string }) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    quantity: decimalToInput(row.quantity),
    unit: row.unit,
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
