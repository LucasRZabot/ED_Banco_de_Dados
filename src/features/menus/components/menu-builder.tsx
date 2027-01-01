"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { MEAL_SERVICES, MEAL_SERVICE_LABELS, UNITS } from "../labels";
import { filterCatalog } from "../selection";
import type { MealService } from "@/generated/prisma/enums";

export type BuilderFood = {
  id: string;
  name: string;
  description: string;
  quantity: string;
  unit: string;
};

type DayOption = { ymd: string; dateLabel: string; weekdayLabel: string; slug: string };
type CatalogRow = BuilderFood & { origin: string; included: boolean };

export function MenuBuilder({
  menuId,
  service,
  day,
  days,
  catalog,
  included,
}: {
  menuId: string;
  service: MealService;
  day: DayOption;
  days: DayOption[];
  catalog: CatalogRow[];
  included: BuilderFood[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [manualOpen, setManualOpen] = useState(false);
  const [editing, setEditing] = useState<BuilderFood | null>(null);
  const [query, setQuery] = useState("");
  const serviceLabel = MEAL_SERVICE_LABELS[service];
  const visible = useMemo(() => filterCatalog(catalog, query), [catalog, query]);

  function openDay(nextDay: string, nextService: string) {
    router.push(`/nutricao/cardapios/${menuId}?dia=${nextDay}&servico=${nextService}`);
  }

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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="servico">Serviço</Label>
          <NativeSelect
            id="servico"
            value={service}
            onChange={(event) => openDay(day.ymd, event.target.value)}
          >
            {MEAL_SERVICES.map((item) => (
              <NativeSelectOption key={item} value={item}>
                {MEAL_SERVICE_LABELS[item]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {days.map((option) => (
          <Button
            key={option.ymd}
            size="sm"
            variant={option.ymd === day.ymd ? "default" : "outline"}
            onClick={() => openDay(option.ymd, service)}
          >
            {option.weekdayLabel} {option.dateLabel}
          </Button>
        ))}
      </div>

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(18rem,1fr)]">
        <Card className="flex h-[min(72vh,48rem)] min-h-[32rem] flex-col py-0">
          <CardHeader className="border-b pt-4">
            <CardTitle>Itens do {serviceLabel}</CardTitle>
            <CardDescription>
              {catalog.length} {catalog.length === 1 ? "alimento" : "alimentos"}. Pesquise e clique para incluir no cardápio deste dia.
            </CardDescription>
          </CardHeader>
          <div className="border-b px-4 py-3">
            <Label htmlFor="busca-itens" className="sr-only">
              Pesquisar alimento
            </Label>
            <Input
              id="busca-itens"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Pesquisar alimento"
              autoComplete="off"
            />
            {query.trim() ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {visible.length} de {catalog.length}
              </p>
            ) : null}
          </div>
          {catalog.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              Nenhum alimento cadastrado no {serviceLabel.toLowerCase()}.{" "}
              <Link href={`/nutricao/refeicoes/${day.slug}`} className="text-primary underline-offset-4 hover:underline">
                Cadastrar na refeição
              </Link>
            </p>
          ) : visible.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nenhum alimento encontrado para essa pesquisa.</p>
          ) : (
            <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
              {visible.map((food) => (
                <li key={food.id}>
                  <button
                    type="button"
                    disabled={pending || food.included}
                    onClick={() =>
                      run(
                        () => includeCatalogItem(menuId, food.id, day.ymd),
                        `${food.name} entrou no cardápio de ${day.weekdayLabel.toLowerCase()}.`,
                      )
                    }
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{food.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {food.description} · {formatQuantity(food.quantity)} {food.unit} · {food.origin}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-primary">
                      {food.included ? "Incluído" : "Incluir"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex h-[min(72vh,48rem)] min-h-[32rem] flex-col py-0">
          <CardHeader className="border-b pt-4">
            <CardTitle>
              Cardápio de {day.weekdayLabel.toLowerCase()}, {day.dateLabel}
            </CardTitle>
            <CardDescription>O que entrou neste dia. Editar e Excluir valem só para esta data.</CardDescription>
          </CardHeader>
          {included.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              Nenhum alimento neste dia. Clique em um item do {serviceLabel.toLowerCase()} à esquerda.
            </p>
          ) : (
            <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
              {included.map((food) => (
                <li key={food.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{food.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {food.description} · {formatQuantity(food.quantity)} {food.unit}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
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
                </li>
              ))}
            </ul>
          )}
          <div className="border-t px-4 py-3">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => setManualOpen(true)}>
              Incluir item avulso
            </Button>
          </div>
        </Card>
      </div>

      <ManualDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        pending={pending}
        onSave={(input, after) =>
          run(
            () => includeManualItem({ ...input, menuId, day: day.ymd, service }),
            "Alimento incluído no cardápio.",
            after,
          )
        }
      />
      <EditComponentDialog
        food={editing}
        pending={pending}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onSave={(input) => run(() => updateComponent(input), "Alimento atualizado.", () => setEditing(null))}
      />
    </div>
  );
}

function ManualDialog({
  open,
  onOpenChange,
  pending,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onSave: (
    input: { name: string; description: string; quantity: string; unit: string },
    after: () => void,
  ) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Incluir item avulso</DialogTitle>
          <DialogDescription>Para um alimento que ainda não está na lista do serviço.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            onSave(
              {
                name: String(data.get("name") ?? ""),
                description: String(data.get("description") ?? ""),
                quantity: String(data.get("quantity") ?? ""),
                unit: String(data.get("unit") ?? "KG"),
              },
              () => {
                form.reset();
                onOpenChange(false);
              },
            );
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="manual-name">Alimento</Label>
            <Input id="manual-name" name="name" required />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="manual-description">Descrição</Label>
            <Input id="manual-description" name="description" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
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
          <DialogDescription>Vale só para este dia do cardápio.</DialogDescription>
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
