import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listRecipeDays } from "@/features/menus/queries";

export const metadata: Metadata = { title: "Refeições" };

export default function MealsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <MealsContent />
    </Suspense>
  );
}

async function MealsContent() {
  const days = await listRecipeDays();

  return (
    <>
      <PageHeader
        title="Refeições"
        description="Cada linha é um dia da semana. Abra o dia para cadastrar o café da manhã, o almoço, o jantar e a ceia. No cardápio, esses alimentos entram na data escolhida."
        actions={
          <Button variant="outline" nativeButton={false} render={<Link href="/nutricao/cardapios" />}>
            Ir para o cardápio
          </Button>
        }
      />
      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Dia da semana</TableHead>
              <TableHead>Café da manhã</TableHead>
              <TableHead>Almoço</TableHead>
              <TableHead>Jantar</TableHead>
              <TableHead>Ceia</TableHead>
              <TableHead className="text-right">Ação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {days.map((day) => (
              <TableRow key={day.weekday}>
                <TableCell className="font-medium">{day.label}</TableCell>
                {day.services.map((service) => (
                  <TableCell key={service.service} className="tabular-nums">
                    {service.itemCount}
                  </TableCell>
                ))}
                <TableCell className="text-right">
                  <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/nutricao/refeicoes/${day.slug}`} />}>
                    Abrir
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
