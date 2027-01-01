import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RecipeDay } from "@/features/menus/components/recipe-day";
import { RECIPE_SERVICES, weekdayFromSlug } from "@/features/menus/labels";
import { getRecipeDay } from "@/features/menus/queries";
import type { MealService } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Refeição" };

export default function MealPage({ params, searchParams }: PageProps<"/nutricao/refeicoes/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <MealContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function MealContent({
  params,
  searchParams,
}: {
  params: PageProps<"/nutricao/refeicoes/[id]">["params"];
  searchParams: PageProps<"/nutricao/refeicoes/[id]">["searchParams"];
}) {
  const { id } = await params;
  const weekday = weekdayFromSlug(id);
  if (!weekday) notFound();
  const raw = await searchParams;
  const requested = Array.isArray(raw.servico) ? raw.servico[0] : raw.servico;
  const service: MealService = (RECIPE_SERVICES as readonly string[]).includes(requested ?? "")
    ? (requested as MealService)
    : "LUNCH";
  const day = await getRecipeDay(weekday);

  return (
    <>
      <PageHeader
        title={day.label}
        description="Cadastre os alimentos do café da manhã, do almoço, do jantar e da ceia. Depois inclua esses itens no cardápio."
        actions={
          <>
            <Button variant="outline" nativeButton={false} render={<Link href="/nutricao/refeicoes" />}>
              Voltar
            </Button>
            <Button nativeButton={false} render={<Link href="/nutricao/cardapios" />}>
              Ir para o cardápio
            </Button>
          </>
        }
      />
      <RecipeDay slug={day.slug} groups={day.services} initialService={service} />
    </>
  );
}
