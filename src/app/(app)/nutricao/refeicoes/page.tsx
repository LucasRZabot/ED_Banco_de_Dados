import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CreateMealPanel, ToggleMealButton } from "@/features/menus/components/meal-forms";
import { listMealTemplates } from "@/features/menus/queries";

export const metadata: Metadata = { title: "Refeições" };

export default function MealsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <MealsContent />
    </Suspense>
  );
}

async function MealsContent() {
  const meals = await listMealTemplates();

  return (
    <>
      <PageHeader
        title="Refeições"
        description="Cada dia e serviço guarda a lista de alimentos uma vez. No cardápio da semana, a nutricionista seleciona essa refeição e transfere só o que entra naquela semana."
      />
      <Card>
        <CardContent>
          <CreateMealPanel />
        </CardContent>
      </Card>
      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Refeição</TableHead>
              <TableHead>Alimentos</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {meals.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  Nenhuma refeição ainda. Inclua os 7 dias do almoço para começar.
                </TableCell>
              </TableRow>
            ) : (
              meals.map((meal) => (
                <TableRow key={meal.id} className={meal.active ? undefined : "text-muted-foreground"}>
                  <TableCell className="font-medium">{meal.label}</TableCell>
                  <TableCell className="tabular-nums">{meal.itemCount}</TableCell>
                  <TableCell>
                    <Badge variant={meal.active ? "outline" : "destructive"}>{meal.active ? "Ativa" : "Inativa"}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/nutricao/refeicoes/${meal.id}`} />}>
                        Abrir
                      </Button>
                      <ToggleMealButton id={meal.id} active={meal.active} />
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
