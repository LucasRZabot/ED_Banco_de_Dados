import { addDays } from "@/lib/dates";
import { WEEKDAY_UTC_DAY } from "./labels";
import type { Weekday } from "@/generated/prisma/enums";

const WEEKDAY_BY_UTC_DAY: Weekday[] = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

export function weekdayOfDate(date: Date): Weekday {
  return WEEKDAY_BY_UTC_DAY[date.getUTCDay()] ?? "MONDAY";
}

/** Cada dia civil do período, em meia-noite UTC. */
export function periodDays(startsOn: Date, endsOn: Date) {
  const days: Date[] = [];
  const end = endsOn.getTime();
  for (let cursor = new Date(startsOn); cursor.getTime() <= end; cursor = addDays(cursor, 1)) {
    days.push(cursor);
  }
  return days;
}

/** Marca os itens do almoço que já entraram no cardápio daquele dia. A lista completa permanece. */
export function withIncludedFlag<T extends { id: string }>(catalog: readonly T[], takenSourceIds: ReadonlySet<string>) {
  return catalog.map((item) => ({ ...item, included: takenSourceIds.has(item.id) }));
}

function searchable(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR");
}

/** Filtra a lista do almoço pelo nome, descrição ou dia de origem. Acentos não importam. */
export function filterCatalog<T extends { name: string; description: string; origin?: string }>(
  catalog: readonly T[],
  query: string,
) {
  const needle = searchable(query.trim());
  if (!needle) return [...catalog];
  return catalog.filter((item) => searchable(`${item.name} ${item.description} ${item.origin ?? ""}`).includes(needle));
}

/** Datas do período que caem no dia da semana da refeição. Datas em meia-noite UTC. */
export function weekdayDates(startsOn: Date, endsOn: Date, weekday: Weekday) {
  const target = WEEKDAY_UTC_DAY[weekday];
  const dates: Date[] = [];
  const end = endsOn.getTime();
  for (let cursor = new Date(startsOn); cursor.getTime() <= end; cursor = addDays(cursor, 1)) {
    if (cursor.getUTCDay() === target) dates.push(cursor);
  }
  return dates;
}
