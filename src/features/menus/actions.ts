"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { MealService, Weekday } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { requireNutrition } from "@/lib/dal";
import { parseDateOnly } from "@/lib/dates";
import { db } from "@/lib/db";
import { WEEKDAYS } from "./labels";
import {
  manualComponentSchema,
  mealItemSchema,
  mealTemplateSchema,
  mealWeekSchema,
  menuHeaderSchema,
  updateComponentSchema,
  updateMealItemSchema,
  updateMenuSchema,
} from "./schemas";

export type MenuActionState =
  | {
      ok?: boolean;
      error?: string;
      fieldErrors?: Record<string, string[] | undefined>;
      created?: number;
    }
  | undefined;

function invalid(error: z.ZodError): MenuActionState {
  return { fieldErrors: z.flattenError(error).fieldErrors };
}

function touchMeals(id?: string) {
  revalidatePath("/nutricao/refeicoes");
  if (id) revalidatePath(`/nutricao/refeicoes/${id}`);
}

function touchMenus(id?: string) {
  revalidatePath("/nutricao/cardapios");
  if (id) revalidatePath(`/nutricao/cardapios/${id}`);
}

async function nextMealPosition(templateId: string) {
  const last = await db.mealItem.aggregate({ where: { templateId }, _max: { position: true } });
  return (last._max.position ?? 0) + 1;
}

async function nextComponentPosition(menuId: string, weekday: Weekday, service: MealService) {
  const last = await db.menuComponent.aggregate({
    where: { menuId, weekday, service },
    _max: { position: true },
  });
  return (last._max.position ?? 0) + 1;
}

export async function createMealTemplate(_prev: MenuActionState, formData: FormData): Promise<MenuActionState> {
  await requireNutrition();
  const parsed = mealTemplateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  try {
    await db.mealTemplate.create({ data: parsed.data });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "Essa refeição já existe para o dia e o serviço escolhidos." };
    }
    throw err;
  }
  touchMeals();
  return { ok: true };
}

export async function ensureMealWeek(service: string): Promise<MenuActionState> {
  await requireNutrition();
  const parsed = mealWeekSchema.safeParse({ service });
  if (!parsed.success) return invalid(parsed.error);
  const result = await db.mealTemplate.createMany({
    data: WEEKDAYS.map((weekday) => ({ weekday, service: parsed.data.service })),
    skipDuplicates: true,
  });
  touchMeals();
  return { ok: true, created: result.count };
}

export async function setMealTemplateActive(id: string, active: boolean): Promise<MenuActionState> {
  await requireNutrition();
  await db.mealTemplate.update({ where: { id }, data: { active } });
  touchMeals(id);
  touchMenus();
  return { ok: true };
}

export async function createMealItem(_prev: MenuActionState, formData: FormData): Promise<MenuActionState> {
  await requireNutrition();
  const parsed = mealItemSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const template = await db.mealTemplate.findUnique({ where: { id: parsed.data.templateId }, select: { id: true } });
  if (!template) return { error: "Refeição não encontrada." };
  await db.mealItem.create({
    data: {
      templateId: parsed.data.templateId,
      name: parsed.data.name,
      description: parsed.data.description,
      quantity: parsed.data.quantity,
      unit: parsed.data.unit,
      position: await nextMealPosition(parsed.data.templateId),
    },
  });
  touchMeals(parsed.data.templateId);
  return { ok: true };
}

export async function updateMealItem(input: {
  id: string;
  name: string;
  description: string;
  quantity: string;
  unit: string;
}): Promise<MenuActionState> {
  await requireNutrition();
  const parsed = updateMealItemSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const item = await db.mealItem.findUnique({ where: { id: parsed.data.id }, select: { templateId: true } });
  if (!item) return { error: "Alimento não encontrado." };
  await db.mealItem.update({
    where: { id: parsed.data.id },
    data: {
      name: parsed.data.name,
      description: parsed.data.description,
      quantity: parsed.data.quantity,
      unit: parsed.data.unit,
    },
  });
  touchMeals(item.templateId);
  return { ok: true };
}

export async function deleteMealItem(id: string): Promise<MenuActionState> {
  await requireNutrition();
  const item = await db.mealItem.findUnique({ where: { id }, select: { templateId: true } });
  if (!item) return { error: "Alimento não encontrado." };
  await db.mealItem.delete({ where: { id } });
  touchMeals(item.templateId);
  touchMenus();
  return { ok: true };
}

export async function createMenu(_prev: MenuActionState, formData: FormData): Promise<MenuActionState> {
  const user = await requireNutrition();
  const parsed = menuHeaderSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const menu = await db.menu.create({
    data: {
      description: parsed.data.description,
      startsOn: parseDateOnly(parsed.data.startsOn),
      endsOn: parseDateOnly(parsed.data.endsOn),
      recipeType: parsed.data.recipeType,
      createdById: user.id,
    },
  });
  touchMenus(menu.id);
  redirect(`/nutricao/cardapios/${menu.id}`);
}

export async function updateMenu(_prev: MenuActionState, formData: FormData): Promise<MenuActionState> {
  await requireNutrition();
  const parsed = updateMenuSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  await db.menu.update({
    where: { id: parsed.data.id },
    data: {
      description: parsed.data.description,
      startsOn: parseDateOnly(parsed.data.startsOn),
      endsOn: parseDateOnly(parsed.data.endsOn),
      recipeType: parsed.data.recipeType,
    },
  });
  touchMenus(parsed.data.id);
  return { ok: true };
}

export async function deleteMenu(id: string): Promise<MenuActionState> {
  await requireNutrition();
  await db.menu.delete({ where: { id } });
  touchMenus();
  redirect("/nutricao/cardapios");
}

export async function includeCatalogItem(menuId: string, itemId: string): Promise<MenuActionState> {
  await requireNutrition();
  const [menu, item] = await Promise.all([
    db.menu.findUnique({ where: { id: menuId }, select: { id: true } }),
    db.mealItem.findUnique({
      where: { id: itemId },
      include: { template: { select: { weekday: true, service: true, active: true } } },
    }),
  ]);
  if (!menu) return { error: "Cardápio não encontrado." };
  if (!item) return { error: "Esse alimento não está mais na refeição." };
  try {
    await db.menuComponent.create({
      data: {
        menuId,
        weekday: item.template.weekday,
        service: item.template.service,
        sourceItemId: item.id,
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        unit: item.unit,
        position: await nextComponentPosition(menuId, item.template.weekday, item.template.service),
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "Esse alimento já está neste cardápio." };
    }
    throw err;
  }
  touchMenus(menuId);
  return { ok: true };
}

export async function includeManualItem(input: {
  menuId: string;
  templateId: string;
  name: string;
  description: string;
  quantity: string;
  unit: string;
}): Promise<MenuActionState> {
  await requireNutrition();
  const parsed = manualComponentSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const [menu, template] = await Promise.all([
    db.menu.findUnique({ where: { id: parsed.data.menuId }, select: { id: true } }),
    db.mealTemplate.findUnique({
      where: { id: parsed.data.templateId },
      select: { weekday: true, service: true, active: true },
    }),
  ]);
  if (!menu) return { error: "Cardápio não encontrado." };
  if (!template) return { error: "Refeição não encontrada." };
  await db.menuComponent.create({
    data: {
      menuId: parsed.data.menuId,
      weekday: template.weekday,
      service: template.service,
      name: parsed.data.name,
      description: parsed.data.description,
      quantity: parsed.data.quantity,
      unit: parsed.data.unit,
      position: await nextComponentPosition(parsed.data.menuId, template.weekday, template.service),
    },
  });
  touchMenus(parsed.data.menuId);
  return { ok: true };
}

export async function updateComponent(input: {
  id: string;
  name: string;
  description: string;
  quantity: string;
  unit: string;
}): Promise<MenuActionState> {
  await requireNutrition();
  const parsed = updateComponentSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const row = await db.menuComponent.findUnique({ where: { id: parsed.data.id }, select: { menuId: true } });
  if (!row) return { error: "Alimento não encontrado neste cardápio." };
  await db.menuComponent.update({
    where: { id: parsed.data.id },
    data: {
      name: parsed.data.name,
      description: parsed.data.description,
      quantity: parsed.data.quantity,
      unit: parsed.data.unit,
    },
  });
  touchMenus(row.menuId);
  return { ok: true };
}

export async function deleteComponent(id: string): Promise<MenuActionState> {
  await requireNutrition();
  const row = await db.menuComponent.findUnique({ where: { id }, select: { menuId: true } });
  if (!row) return { error: "Alimento não encontrado neste cardápio." };
  await db.menuComponent.delete({ where: { id } });
  touchMenus(row.menuId);
  return { ok: true };
}
