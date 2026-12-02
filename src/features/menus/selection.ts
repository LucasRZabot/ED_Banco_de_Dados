import { addDays } from "@/lib/dates";
import { WEEKDAY_UTC_DAY } from "./labels";
import type { Weekday } from "@/generated/prisma/enums";

/** Alimentos da refeição que ainda não foram transferidos para este cardápio. */
export function availableCatalogItems<T extends { id: string }>(
  catalog: readonly T[],
  takenSourceIds: ReadonlySet<string>,
) {
  return catalog.filter((item) => !takenSourceIds.has(item.id));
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
