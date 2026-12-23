import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MenuForm } from "@/features/menus/components/menu-form";
import { requireNutrition } from "@/lib/dal";
import { addDays, todayInTz, toDateInputValue } from "@/lib/dates";

export const metadata: Metadata = { title: "Novo cardápio" };

export default function NewMenuPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <NewMenuContent />
    </Suspense>
  );
}

async function NewMenuContent() {
  await requireNutrition();
  const startsOn = todayInTz();
  const endsOn = addDays(startsOn, 6);

  return (
    <>
      <PageHeader
        title="Novo cardápio"
        description="Informe a descrição, o período e o tipo da receita. Em seguida escolha a refeição e transfira os alimentos."
        actions={
          <Button variant="outline" nativeButton={false} render={<Link href="/nutricao/cardapios" />}>
            Cancelar
          </Button>
        }
      />
      <Card>
        <CardContent>
          <MenuForm
            submitLabel="Continuar"
            values={{
              description: "",
              startsOn: toDateInputValue(startsOn),
              endsOn: toDateInputValue(endsOn),
              recipeType: "STANDARD",
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
