"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { MealService } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { requireNutrition } from "@/lib/dal";
import { parseDateOnly, toDateInputValue } from "@/lib/dates";
import { db } from "@/lib/db";
import { WEEKDAYS } from "./labels";
import { weekdayOfDate } from "./selection";
import {
  manualComponentSchema,
  mealItemSchema,
  mealTemplateSchema,
  mealWeekSchema,
  updateMealDetailsSchema,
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

async function dayInMenu(menuId: string, ymd: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || toDateInputValue(parseDateOnly(ymd)) !== ymd) {
    return { error: "Dia inválido." } as const;
  }
  const menu = await db.menu.findUnique({
    where: { id: menuId },
    select: { startsOn: true, endsOn: true },
  });
  if (!menu) return { error: "Cardápio não encontrado." } as const;
  const servedOn = parseDateOnly(ymd);
  if (servedOn < menu.startsOn || servedOn > menu.endsOn) {
    return { error: "Esse dia está fora do período do cardápio." } as const;
  }
  return { servedOn, weekday: weekdayOfDate(servedOn) } as const;
}

async function nextComponentPosition(menuId: string, servedOn: Date, service: MealService) {
  const last = await db.menuComponent.aggregate({
    where: { menuId, servedOn, service },
    _max: { position: true },
  });
  return (last._max.position ?? 0) + 1;
}

function mealDetailData(data: {
  description: string;
  servedAt: string;
  durationMinutes: string | null;
  audience: "PATIENT" | "PROFESSIONAL";
  reportGroup: string;
  organization: string;
  facility: string;
}) {
  return {
    description: data.description,
    servedAt: data.servedAt,
    durationMinutes: data.durationMinutes == null ? null : Number(data.durationMinutes),
    forPatients: data.audience === "PATIENT",
    forProfessionals: data.audience === "PROFESSIONAL",
    reportGroup: data.reportGroup,
    organization: data.organization,
    facility: data.facility,
  };
}

export async function createMealTemplate(_prev: MenuActionState, formData: FormData): Promise<MenuActionState> {
  await requireNutrition();
  const parsed = mealTemplateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const details = mealDetailData(parsed.data);
  const existing = await db.mealTemplate.findUnique({
    where: { weekday_service: { weekday: parsed.data.weekday, service: parsed.data.service } },
    select: { id: true, active: true },
  });
  if (existing?.active) return { error: "Essa refeição já existe para o dia e o serviço escolhidos." };
  if (existing) {
    await db.mealTemplate.update({ where: { id: existing.id }, data: { ...details, active: true } });
  } else {
    await db.mealTemplate.create({
      data: { weekday: parsed.data.weekday, service: parsed.data.service, ...details },
    });
  }
  touchMeals();
  return { ok: true };
}

export async function updateMealDetails(_prev: MenuActionState, formData: FormData): Promise<MenuActionState> {
  await requireNutrition();
  const parsed = updateMealDetailsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);
  const row = await db.mealTemplate.findUnique({ where: { id: parsed.data.id }, select: { id: true } });
  if (!row) return { error: "Refeição não encontrada." };
  await db.mealTemplate.update({ where: { id: row.id }, data: mealDetailData(parsed.data) });
  touchMeals(row.id);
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

export async function includeCatalogItem(menuId: string, itemId: string, day: string): Promise<MenuActionState> {
  await requireNutrition();
  const target = await dayInMenu(menuId, day);
  if ("error" in target) return target;
  const item = await db.mealItem.findUnique({
    where: { id: itemId },
    include: { template: { select: { service: true, active: true } } },
  });
  if (!item?.template.active) return { error: "Esse alimento não está mais na refeição." };
  try {
    await db.menuComponent.create({
      data: {
        menuId,
        servedOn: target.servedOn,
        weekday: target.weekday,
        service: item.template.service,
        sourceItemId: item.id,
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        unit: item.unit,
        position: await nextComponentPosition(menuId, target.servedOn, item.template.service),
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "Esse alimento já está no cardápio deste dia." };
    }
    throw err;
  }
  touchMenus(menuId);
  return { ok: true };
}

export async function includeManualItem(input: {
  menuId: string;
  day: string;
  service: string;
  name: string;
  description: string;
  quantity: string;
  unit: string;
}): Promise<MenuActionState> {
  await requireNutrition();
  const parsed = manualComponentSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const target = await dayInMenu(parsed.data.menuId, parsed.data.day);
  if ("error" in target) return target;
  await db.menuComponent.create({
    data: {
      menuId: parsed.data.menuId,
      servedOn: target.servedOn,
      weekday: target.weekday,
      service: parsed.data.service,
      name: parsed.data.name,
      description: parsed.data.description,
      quantity: parsed.data.quantity,
      unit: parsed.data.unit,
      position: await nextComponentPosition(parsed.data.menuId, target.servedOn, parsed.data.service),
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
