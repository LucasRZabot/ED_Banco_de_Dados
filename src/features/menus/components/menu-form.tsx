"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { FieldError } from "@/components/shared/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createMenu, deleteMenu, updateMenu } from "../actions";
import { RECIPE_TYPES, RECIPE_TYPE_LABELS } from "../labels";
import type { RecipeType } from "@/generated/prisma/enums";

export function MenuForm({
  menuId,
  values,
  submitLabel,
}: {
  menuId?: string;
  values: { description: string; startsOn: string; endsOn: string; recipeType: RecipeType };
  submitLabel: string;
}) {
  const [state, action, pending] = useActionState(menuId ? updateMenu : createMenu, undefined);

  useEffect(() => {
    if (state?.ok) toast.success("Cardápio atualizado.");
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {menuId ? <input type="hidden" name="id" value={menuId} /> : null}
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor="description">Descrição do cardápio</Label>
        <Input
          id="description"
          name="description"
          defaultValue={values.description}
          placeholder="Cardápio da semana — obstetrícia"
          required
        />
        <FieldError messages={state?.fieldErrors?.description} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="startsOn">Data de início</Label>
        <Input id="startsOn" name="startsOn" type="date" defaultValue={values.startsOn} required />
        <FieldError messages={state?.fieldErrors?.startsOn} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="endsOn">Data de fim</Label>
        <Input id="endsOn" name="endsOn" type="date" defaultValue={values.endsOn} required />
        <FieldError messages={state?.fieldErrors?.endsOn} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="recipeType">Tipo da receita</Label>
        <NativeSelect id="recipeType" name="recipeType" defaultValue={values.recipeType} className="w-full">
          {RECIPE_TYPES.map((type) => (
            <NativeSelectOption key={type} value={type}>
              {RECIPE_TYPE_LABELS[type]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <FieldError messages={state?.fieldErrors?.recipeType} />
      </div>
      <div className="flex items-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function DeleteMenuButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        Excluir
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir cardápio</DialogTitle>
            <DialogDescription>Os alimentos transferidos para esta semana saem junto. As refeições cadastradas permanecem.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  await deleteMenu(id);
                })
              }
            >
              {pending ? "Excluindo…" : "Excluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
