"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { deleteComponent, includeCatalogItem, includeManualItem, updateComponent } from "../actions";
import type { MenuActionState } from "../actions";
import { formatQuantity } from "../format";
import { UNITS } from "../labels";

export type BuilderFood = {
  id: string;
  name: string;
  description: string;
  quantity: string;
  unit: string;
};

type MealChoice = { id: string; label: string; itemCount: number };

export function MenuBuilder({
  menuId,
  meals,
  selected,
  available,
  included,
}: {
  menuId: string;
  meals: MealChoice[];
  selected: { id: string; label: string; dateHint: string } | null;
  available: BuilderFood[];
  included: BuilderFood[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [includeOpen, setIncludeOpen] = useState(false);
  const [editing, setEditing] = useState<BuilderFood | null>(null);

  function run(task: () => Promise<MenuActionState>, success: string, after?: () => void) {
    startTransition(async () => {
      const result = await task();
      if (result?.error || result?.fieldErrors) {
        toast.error(result.error ?? Object.values(result.fieldErrors ?? {}).flat()[0] ?? "Não foi possível salvar.");
        return;
      }
      toast.success(success);
      after?.();
    });
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="refeicao">Refeição</Label>
        <NativeSelect
          id="refeicao"
          className="w-full sm:w-80"
          value={selected?.id ?? ""}
          onChange={(event) => {
            const value = event.target.value;
            router.push(value ? `/nutricao/cardapios/${menuId}?refeicao=${value}` : `/nutricao/cardapios/${menuId}`);
          }}
        >
          <NativeSelectOption value="">Selecione a refeição…</NativeSelectOption>
          {meals.map((meal) => (
            <NativeSelectOption key={meal.id} value={meal.id}>
              {meal.label} ({meal.itemCount} {meal.itemCount === 1 ? "alimento" : "alimentos"})
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {selected ? <p className="text-sm text-muted-foreground">{selected.dateHint}</p> : null}
      </div>

      {selected ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="py-0">
            <CardHeader className="border-b pt-4">
              <CardTitle>Itens de {selected.label}</CardTitle>
              <CardDescription>Lista cadastrada nesta refeição. Incluir transfere o alimento para o cardápio.</CardDescription>
            </CardHeader>
            <FoodTable
              rows={available}
              empty={
                (meals.find((meal) => meal.id === selected.id)?.itemCount ?? 0) === 0
                  ? "Esta refeição ainda não tem alimentos cadastrados."
                  : "Todos os alimentos desta refeição já estão neste cardápio."
              }
              footer={
                <p className="px-4 py-3 text-sm">
                  <Link href={`/nutricao/refeicoes/${selected.id}`} className="text-primary underline-offset-4 hover:underline">
                    Cadastrar alimentos nesta refeição
                  </Link>
                </p>
              }
              renderActions={(food) => (
                <Button
                  size="xs"
                  disabled={pending}
                  onClick={() =>
                    run(() => includeCatalogItem(menuId, food.id), "Alimento incluído no cardápio.")
                  }
                >
                  Incluir
                </Button>
              )}
            />
          </Card>

          <Card className="py-0">
            <CardHeader className="border-b pt-4">
              <CardTitle>Receita neste cardápio</CardTitle>
              <CardDescription>O que entrou em {selected.label} nesta semana. Incluir, Editar e Excluir ficam em cada linha.</CardDescription>
              <CardAction>
                <Button size="sm" disabled={pending} onClick={() => setIncludeOpen(true)}>
                  Incluir
                </Button>
              </CardAction>
            </CardHeader>
            <FoodTable
              rows={included}
              empty="Nenhum alimento transferido para esta refeição neste cardápio."
              renderActions={(food) => (
                <div className="flex flex-wrap justify-end gap-1">
                  <Button size="xs" variant="outline" disabled={pending} onClick={() => setIncludeOpen(true)}>
                    Incluir
                  </Button>
                  <Button size="xs" variant="outline" disabled={pending} onClick={() => setEditing(food)}>
                    Editar
                  </Button>
                  <Button
                    size="xs"
                    variant="destructive"
                    disabled={pending}
                    onClick={() => run(() => deleteComponent(food.id), "Alimento excluído do cardápio.")}
                  >
                    Excluir
                  </Button>
                </div>
              )}
            />
          </Card>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Selecione a refeição, por exemplo Almoço de segunda-feira, para ver a lista de alimentos e a receita lado a lado.
        </p>
      )}

      {selected ? (
        <IncludeDialog
          open={includeOpen}
          onOpenChange={setIncludeOpen}
          menuId={menuId}
          templateId={selected.id}
          label={selected.label}
          available={available}
          pending={pending}
          onInclude={(itemId) => run(() => includeCatalogItem(menuId, itemId), "Alimento incluído no cardápio.")}
          onManual={(input, after) => run(() => includeManualItem(input), "Alimento incluído no cardápio.", after)}
        />
      ) : null}

      <EditComponentDialog
        food={editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        pending={pending}
        onSave={(input) =>
          run(
            () => updateComponent(input),
            "Alimento atualizado.",
            () => setEditing(null),
          )
        }
      />
    </div>
  );
}

function FoodTable({
  rows,
  empty,
  footer,
  renderActions,
}: {
  rows: BuilderFood[];
  empty: string;
  footer?: React.ReactNode;
  renderActions: (food: BuilderFood) => React.ReactNode;
}) {
  if (rows.length === 0) {
    return (
      <>
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">{empty}</p>
        {footer}
      </>
    );
  }

  return (
    <>
      <ul className="divide-y">
        {rows.map((food) => (
          <li key={food.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="min-w-0">
              <div className="truncate font-medium">{food.name}</div>
              <div className="truncate text-xs text-muted-foreground">
                {food.description} · {formatQuantity(food.quantity)} {food.unit}
              </div>
            </div>
            <div className="shrink-0">{renderActions(food)}</div>
          </li>
        ))}
      </ul>
      {footer}
    </>
  );
}

function IncludeDialog({
  open,
  onOpenChange,
  menuId,
  templateId,
  label,
  available,
  pending,
  onInclude,
  onManual,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menuId: string;
  templateId: string;
  label: string;
  available: BuilderFood[];
  pending: boolean;
  onInclude: (itemId: string) => void;
  onManual: (
    input: {
      menuId: string;
      templateId: string;
      name: string;
      description: string;
      quantity: string;
      unit: string;
    },
    after: () => void,
  ) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Incluir alimento</DialogTitle>
          <DialogDescription>Lista dos alimentos cadastrados em {label} que ainda não entraram neste cardápio.</DialogDescription>
        </DialogHeader>
        <div className="grid max-h-52 gap-2 overflow-y-auto">
          {available.length === 0 ? (
            <p className="text-sm text-muted-foreground">Não há alimentos pendentes nesta refeição.</p>
          ) : (
            available.map((food) => (
              <div key={food.id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                <div>
                  <div className="font-medium">{food.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatQuantity(food.quantity)} {food.unit}
                  </div>
                </div>
                <Button size="xs" disabled={pending} onClick={() => onInclude(food.id)}>
                  Incluir
                </Button>
              </div>
            ))
          )}
        </div>
        <form
          className="grid gap-3 border-t pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            onManual(
              {
                menuId,
                templateId,
                name: String(data.get("name") ?? ""),
                description: String(data.get("description") ?? ""),
                quantity: String(data.get("quantity") ?? ""),
                unit: String(data.get("unit") ?? "KG"),
              },
              () => form.reset(),
            );
          }}
        >
          <p className="text-sm font-medium">Item que ainda não está na refeição</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="manual-name">Alimento</Label>
              <Input id="manual-name" name="name" required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="manual-description">Descrição</Label>
              <Input id="manual-description" name="description" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="manual-quantity">Quantidade por porção</Label>
              <Input id="manual-quantity" name="quantity" defaultValue="1" inputMode="decimal" required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="manual-unit">Unidade</Label>
              <NativeSelect id="manual-unit" name="unit" defaultValue="KG" className="w-full">
                {UNITS.map((unit) => (
                  <NativeSelectOption key={unit} value={unit}>
                    {unit}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              Incluir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditComponentDialog({
  food,
  onOpenChange,
  pending,
  onSave,
}: {
  food: BuilderFood | null;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onSave: (input: { id: string; name: string; description: string; quantity: string; unit: string }) => void;
}) {
  return (
    <Dialog open={food != null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Editar componente</DialogTitle>
          <DialogDescription>Vale só para este cardápio.</DialogDescription>
        </DialogHeader>
        {food ? (
          <form
            key={food.id}
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              onSave({
                id: food.id,
                name: String(data.get("name") ?? ""),
                description: String(data.get("description") ?? ""),
                quantity: String(data.get("quantity") ?? ""),
                unit: String(data.get("unit") ?? ""),
              });
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="edit-name">Alimento</Label>
              <Input id="edit-name" name="name" defaultValue={food.name} required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-description">Descrição do componente</Label>
              <Input id="edit-description" name="description" defaultValue={food.description} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="edit-quantity">Quantidade por porção</Label>
                <Input id="edit-quantity" name="quantity" defaultValue={food.quantity} inputMode="decimal" required />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-unit">Unidade de medida</Label>
                <NativeSelect id="edit-unit" name="unit" defaultValue={food.unit} className="w-full">
                  {UNITS.map((unit) => (
                    <NativeSelectOption key={unit} value={unit}>
                      {unit}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Salvando…" : "Salvar"}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
