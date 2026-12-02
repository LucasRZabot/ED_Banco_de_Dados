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
import { WEEKDAY_LABELS } from "@/features/menus/labels";
import { getMealTemplate, getMenu, listMealTemplates } from "@/features/menus/queries";
import { availableCatalogItems, weekdayDates } from "@/features/menus/selection";
import { toDateInputValue } from "@/lib/dates";
import { formatDateOnly } from "@/lib/format";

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

  const requestedId = Array.isArray(raw.refeicao) ? raw.refeicao[0] : raw.refeicao;
  const templates = await listMealTemplates();
  const options = templates.filter((template) => template.active || template.id === requestedId);
  const selectedRow = options.find((template) => template.id === requestedId) ?? null;
  const selectedTemplate = selectedRow ? await getMealTemplate(selectedRow.id) : null;

  const included = selectedTemplate
    ? menu.components.filter(
        (component) => component.weekday === selectedTemplate.weekday && component.service === selectedTemplate.service,
      )
    : [];
  const taken = new Set(included.flatMap((component) => (component.sourceItemId ? [component.sourceItemId] : [])));
  const available = selectedTemplate ? availableCatalogItems(selectedTemplate.items, taken) : [];
  const dates = selectedTemplate ? weekdayDates(menu.startsOn, menu.endsOn, selectedTemplate.weekday) : [];
  const weekdayLabel = selectedTemplate ? WEEKDAY_LABELS[selectedTemplate.weekday] : "";
  const dateHint = !selectedTemplate
    ? ""
    : dates.length
      ? `Neste período, ${weekdayLabel} cai em ${dates.map((date) => formatDateOnly(date)).join(", ")}.`
      : `Nenhuma ${weekdayLabel.toLowerCase()} cai entre as datas deste cardápio.`;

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
          <CardTitle>Montar a refeição</CardTitle>
          <CardDescription>
            Selecione a refeição. À esquerda ficam os alimentos cadastrados nela. À direita, a receita deste cardápio.
            Incluir transfere o item; Editar e Excluir ajustam só esta semana.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MenuBuilder
            menuId={menu.id}
            meals={options.map((template) => ({ id: template.id, label: template.label, itemCount: template.itemCount }))}
            selected={
              selectedTemplate
                ? { id: selectedTemplate.id, label: selectedTemplate.label, dateHint }
                : null
            }
            available={available.map(({ id: itemId, name, description, quantity, unit }) => ({
              id: itemId,
              name,
              description,
              quantity,
              unit,
            }))}
            included={included.map(({ id: itemId, name, description, quantity, unit }) => ({
              id: itemId,
              name,
              description,
              quantity,
              unit,
            }))}
          />
        </CardContent>
      </Card>
    </>
  );
}
