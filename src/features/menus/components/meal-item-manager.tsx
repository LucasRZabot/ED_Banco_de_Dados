"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { FieldError } from "@/components/shared/field-error";
import { Button } from "@/components/ui/button";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createMealItem, deleteMealItem, updateMealItem } from "../actions";
import { formatQuantity } from "../format";
import { UNITS } from "../labels";
import { filterCatalog } from "../selection";

export type MealFoodRow = {
  id: string;
  name: string;
  description: string;
  quantity: string;
  unit: string;
};

export function MealItemManager({ templateId, items }: { templateId: string; items: MealFoodRow[] }) {
  const [query, setQuery] = useState("");
  const visible = useMemo(() => filterCatalog(items, query), [items, query]);

  return (
    <div className="grid gap-4">
      <CreateMealItemForm templateId={templateId} />
      <div className="grid gap-2">
        <Label htmlFor={`busca-${templateId}`} className="sr-only">
          Pesquisar alimento
        </Label>
        <Input
          id={`busca-${templateId}`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Pesquisar alimento"
          autoComplete="off"
          className="max-w-sm"
        />
        {query.trim() ? (
          <p className="text-xs text-muted-foreground">
            {visible.length} de {items.length}
          </p>
        ) : null}
      </div>
      <div className="max-h-[min(60vh,36rem)] overflow-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Lista de itens para refeições</TableHead>
            <TableHead>Descrição do componente</TableHead>
            <TableHead>Quantidade por porção</TableHead>
            <TableHead>Unidade de medida</TableHead>
            <TableHead className="text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                Nenhum alimento nesta refeição. Inclua arroz, feijão e os demais itens do dia.
              </TableCell>
            </TableRow>
          ) : visible.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                Nenhum alimento encontrado para essa pesquisa.
              </TableCell>
            </TableRow>
          ) : (
            visible.map((item) => <MealItemRow key={item.id} item={item} />)
          )}
        </TableBody>
      </Table>
      </div>
    </div>
  );
}

function CreateMealItemForm({ templateId }: { templateId: string }) {
  const [state, action, pending] = useActionState(createMealItem, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      toast.success("Alimento incluído na refeição.");
      formRef.current?.reset();
    }
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <form ref={formRef} id="novo-item" action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="templateId" value={templateId} />
          <FoodFields idPrefix="meal-item" errors={state?.fieldErrors} />
      <Button type="submit" disabled={pending}>
        {pending ? "Salvando…" : "Incluir"}
      </Button>
    </form>
  );
}

function MealItemRow({ item }: { item: MealFoodRow }) {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);

  return (
    <TableRow>
      <TableCell className="font-medium">{item.name}</TableCell>
      <TableCell>{item.description}</TableCell>
      <TableCell className="tabular-nums">{formatQuantity(item.quantity)}</TableCell>
      <TableCell>{item.unit}</TableCell>
      <TableCell>
        <div className="flex justify-end gap-1">
          <Button
            size="xs"
            variant="outline"
            disabled={pending}
            onClick={() => {
              document.getElementById("novo-item")?.scrollIntoView({ behavior: "smooth", block: "center" });
              document.getElementById("meal-item-name")?.focus();
            }}
          >
            Incluir
          </Button>
          <Button size="xs" variant="outline" disabled={pending} onClick={() => setEditing(true)}>
            Editar
          </Button>
          <Button
            size="xs"
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await deleteMealItem(item.id);
                if (result?.error) toast.error(result.error);
                else toast.success("Alimento excluído da refeição.");
              })
            }
          >
            Excluir
          </Button>
        </div>
        <EditMealItemDialog item={item} open={editing} onOpenChange={setEditing} />
      </TableCell>
    </TableRow>
  );
}

function EditMealItemDialog({
  item,
  open,
  onOpenChange,
}: {
  item: MealFoodRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Editar alimento</DialogTitle>
          <DialogDescription>A alteração vale para os próximos cardápios. Os já montados guardam a cópia.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            startTransition(async () => {
              const result = await updateMealItem({
                id: item.id,
                name: String(data.get("name") ?? ""),
                description: String(data.get("description") ?? ""),
                quantity: String(data.get("quantity") ?? ""),
                unit: String(data.get("unit") ?? ""),
              });
              if (result?.error || result?.fieldErrors) {
                toast.error(result.error ?? Object.values(result.fieldErrors ?? {}).flat()[0] ?? "Não foi possível salvar.");
                return;
              }
              toast.success("Alimento atualizado.");
              onOpenChange(false);
            });
          }}
        >
          <FoodFields
            idPrefix={`edit-${item.id}`}
            defaultName={item.name}
            defaultDescription={item.description}
            defaultQuantity={item.quantity}
            defaultUnit={item.unit}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FoodFields({
  idPrefix,
  errors,
  defaultName = "",
  defaultDescription = "",
  defaultQuantity = "1",
  defaultUnit = "KG",
}: {
  idPrefix: string;
  errors?: Record<string, string[] | undefined>;
  defaultName?: string;
  defaultDescription?: string;
  defaultQuantity?: string;
  defaultUnit?: string;
}) {
  const nameId = `${idPrefix}-name`;
  const descriptionId = `${idPrefix}-description`;
  const quantityId = `${idPrefix}-quantity`;
  const unitId = `${idPrefix}-unit`;
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor={nameId}>Alimento</Label>
        <Input id={nameId} name="name" defaultValue={defaultName} placeholder="Arroz" className="w-52" required />
        <FieldError messages={errors?.name} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={descriptionId}>Descrição do componente</Label>
        <Input
          id={descriptionId}
          name="description"
          defaultValue={defaultDescription}
          placeholder="Se vazio, repete o nome"
          className="w-64"
        />
        <FieldError messages={errors?.description} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={quantityId}>Quantidade por porção</Label>
        <Input
          id={quantityId}
          name="quantity"
          defaultValue={defaultQuantity}
          inputMode="decimal"
          className="w-28"
          required
        />
        <FieldError messages={errors?.quantity} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={unitId}>Unidade de medida</Label>
        <NativeSelect id={unitId} name="unit" defaultValue={defaultUnit}>
          {UNITS.map((unit) => (
            <NativeSelectOption key={unit} value={unit}>
              {unit}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <FieldError messages={errors?.unit} />
      </div>
    </>
  );
}
