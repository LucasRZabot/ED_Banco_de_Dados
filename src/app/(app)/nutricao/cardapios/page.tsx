import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RECIPE_TYPE_LABELS } from "@/features/menus/labels";
import { listMenus } from "@/features/menus/queries";
import { formatDateOnly } from "@/lib/format";

export const metadata: Metadata = { title: "Cardápios" };

export default function MenusPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <MenusContent />
    </Suspense>
  );
}

async function MenusContent() {
  const menus = await listMenus();

  return (
    <>
      <PageHeader
        title="Cardápios"
        description="Monte a semana escolhendo a refeição do dia e transferindo os alimentos já cadastrados."
        actions={
          <Button nativeButton={false} render={<Link href="/nutricao/cardapios/novo" />}>
            Novo cardápio
          </Button>
        }
      />
      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Descrição</TableHead>
              <TableHead>Período</TableHead>
              <TableHead>Tipo da receita</TableHead>
              <TableHead>Alimentos</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {menus.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  Nenhum cardápio ainda.
                </TableCell>
              </TableRow>
            ) : (
              menus.map((menu) => (
                <TableRow key={menu.id}>
                  <TableCell className="font-medium">{menu.description}</TableCell>
                  <TableCell>
                    {formatDateOnly(menu.startsOn)} – {formatDateOnly(menu.endsOn)}
                  </TableCell>
                  <TableCell>{RECIPE_TYPE_LABELS[menu.recipeType]}</TableCell>
                  <TableCell className="tabular-nums">{menu.componentCount}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/nutricao/cardapios/${menu.id}`} />}>
                      Abrir
                    </Button>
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
