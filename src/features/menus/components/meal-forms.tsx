"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { FieldError } from "@/components/shared/field-error";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { createMealTemplate, ensureMealWeek, setMealTemplateActive } from "../actions";
import { MEAL_SERVICES, MEAL_SERVICE_LABELS, WEEKDAYS, WEEKDAY_LABELS } from "../labels";
import type { MealService } from "@/generated/prisma/enums";

export function CreateMealPanel() {
  const [state, action, pending] = useActionState(createMealTemplate, undefined);
  const [service, setService] = useState<MealService>("LUNCH");
  const [weekPending, startWeek] = useTransition();

  useEffect(() => {
    if (state?.ok) toast.success("Refeição cadastrada.");
    if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="service">Serviço</Label>
        <NativeSelect
          id="service"
          name="service"
          value={service}
          onChange={(event) => setService(event.target.value as MealService)}
        >
          {MEAL_SERVICES.map((item) => (
            <NativeSelectOption key={item} value={item}>
              {MEAL_SERVICE_LABELS[item]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <FieldError messages={state?.fieldErrors?.service} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="weekday">Dia da semana</Label>
        <NativeSelect id="weekday" name="weekday" defaultValue="MONDAY">
          {WEEKDAYS.map((day) => (
            <NativeSelectOption key={day} value={day}>
              {WEEKDAY_LABELS[day]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <FieldError messages={state?.fieldErrors?.weekday} />
      </div>
      <Button type="submit" disabled={pending || weekPending}>
        {pending ? "Salvando…" : "Incluir refeição"}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={pending || weekPending}
        onClick={() =>
          startWeek(async () => {
            const result = await ensureMealWeek(service);
            if (result?.error) toast.error(result.error);
            else if (result?.created === 0) toast.success("Os 7 dias deste serviço já estavam cadastrados.");
            else toast.success(`${result?.created ?? 0} refeições criadas.`);
          })
        }
      >
        {weekPending ? "Criando…" : "Incluir os 7 dias"}
      </Button>
    </form>
  );
}

export function ToggleMealButton({ id, active }: { id: string; active: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant={active ? "ghost" : "outline"}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await setMealTemplateActive(id, !active);
          if (result?.error) toast.error(result.error);
          else toast.success(active ? "Refeição desativada." : "Refeição reativada.");
        })
      }
    >
      {active ? "Desativar" : "Reativar"}
    </Button>
  );
}
