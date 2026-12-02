import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MealItemManager } from "@/features/menus/components/meal-item-manager";
import { getMealTemplate } from "@/features/menus/queries";

export const metadata: Metadata = { title: "Refeição" };

export default function MealPage({ params }: PageProps<"/nutricao/refeicoes/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <MealContent params={params} />
    </Suspense>
  );
}

async function MealContent({ params }: { params: PageProps<"/nutricao/refeicoes/[id]">["params"] }) {
  const { id } = await params;
  const meal = await getMealTemplate(id);
  if (!meal) notFound();

  return (
    <>
      <PageHeader
        title={meal.label}
        description="Incluir, editar e excluir os alimentos desta refeição. Eles ficam disponíveis para montar o cardápio de qualquer semana."
        actions={
          <Button variant="outline" nativeButton={false} render={<Link href="/nutricao/refeicoes" />}>
            Voltar
          </Button>
        }
      />
      {meal.active ? null : <Badge variant="destructive">Refeição inativa</Badge>}
      <Card>
        <CardContent>
          <MealItemManager templateId={meal.id} items={meal.items} />
        </CardContent>
      </Card>
    </>
  );
}
