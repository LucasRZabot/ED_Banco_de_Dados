import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MenuBuilder } from "@/features/menus/components/menu-builder";
import { DeleteMenuButton, MenuForm } from "@/features/menus/components/menu-form";
import { MEAL_SERVICES, WEEKDAY_LABELS, weekdaySlug } from "@/features/menus/labels";
import { getMenu, listFoodsForService } from "@/features/menus/queries";
import { periodDays, weekdayOfDate, withIncludedFlag } from "@/features/menus/selection";
import { toDateInputValue } from "@/lib/dates";
import { formatDateOnly } from "@/lib/format";
import type { MealService } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Cardápio" };

export default function MenuPage({ params, searchParams }: PageProps<"/nutricao/cardapios/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <MenuContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function MenuContent({
  params,
  searchParams,
}: {
  params: PageProps<"/nutricao/cardapios/[id]">["params"];
  searchParams: PageProps<"/nutricao/cardapios/[id]">["searchParams"];
}) {
  const { id } = await params;
  const raw = await searchParams;
  const menu = await getMenu(id);
  if (!menu) notFound();

  const requestedDay = Array.isArray(raw.dia) ? raw.dia[0] : raw.dia;
  const requestedService = Array.isArray(raw.servico) ? raw.servico[0] : raw.servico;
  const service: MealService = (MEAL_SERVICES as readonly string[]).includes(requestedService ?? "")
    ? (requestedService as MealService)
    : "LUNCH";
  const days = periodDays(menu.startsOn, menu.endsOn).map((date) => {
    const weekday = weekdayOfDate(date);
    return {
      ymd: toDateInputValue(date),
      dateLabel: formatDateOnly(date),
      weekdayLabel: WEEKDAY_LABELS[weekday],
      slug: weekdaySlug(weekday),
    };
  });
  const day = days.find((option) => option.ymd === requestedDay) ?? days[0];
  const foods = await listFoodsForService(service);
  const included = day
    ? menu.components.filter((component) => component.servedOn === day.ymd && component.service === service)
    : [];
  const taken = new Set(included.flatMap((component) => (component.sourceItemId ? [component.sourceItemId] : [])));
  const catalog = withIncludedFlag(foods, taken);

  return (
    <>
      <PageHeader
        title={menu.description}
        description={menu.createdByName ? `Criado por ${menu.createdByName}.` : undefined}
        actions={
          <>
            <Button variant="outline" nativeButton={false} render={<Link href="/nutricao/cardapios" />}>
              Voltar
            </Button>
            <DeleteMenuButton id={menu.id} />
          </>
        }
      />
      <Card>
        <CardHeader>
          <CardTitle>Dados do cardápio</CardTitle>
          <CardDescription>Descrição, período e tipo da receita.</CardDescription>
        </CardHeader>
        <CardContent>
          <MenuForm
            menuId={menu.id}
            submitLabel="Salvar dados"
            values={{
              description: menu.description,
              startsOn: toDateInputValue(menu.startsOn),
              endsOn: toDateInputValue(menu.endsOn),
              recipeType: menu.recipeType,
            }}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Montar o dia</CardTitle>
          <CardDescription>
            À esquerda fica a lista do serviço, começando pelo almoço. Pesquise o alimento e clique para incluí-lo no cardápio daquele dia, à direita.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {day ? (
            <MenuBuilder
              menuId={menu.id}
              service={service}
              day={day}
              days={days}
              catalog={catalog}
              included={included.map(({ id: itemId, name, description, quantity, unit }) => ({
                id: itemId,
                name,
                description,
                quantity,
                unit,
              }))}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Defina um período com pelo menos um dia.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
