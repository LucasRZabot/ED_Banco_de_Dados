"use client";

import { useMemo, useState, useTransition } from "react";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { MealService, Weekday } from "@/generated/prisma/enums";
import { createMealItem, createMealTemplate, deleteMealItem, setMealTemplateActive, updateMealDetails } from "../actions";
import type { MenuActionState } from "../actions";
import { formatQuantity } from "../format";
import { MEAL_SERVICE_LABELS, RECIPE_SERVICES, UNITS, WEEKDAY_LABELS, WEEKDAYS } from "../labels";
import type { RegistryFood, RegistryMeal } from "../queries";

const PAGE_SIZE = 10;
const teal = "bg-teal-500 text-white hover:bg-teal-600";

function yesNo(value: boolean) {
  return value ? "Sim" : "Não";
}

function durationLabel(minutes: number | null) {
  return minutes == null ? "min" : `${minutes} min`;
}

export function MealRegistry({ meals }: { meals: RegistryMeal[] }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<RegistryMeal | null>(null);
  const [creating, setCreating] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [removing, setRemoving] = useState<RegistryMeal | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("pt-BR");
    if (!needle) return meals;
    return meals.filter((meal) => `${meal.code} ${meal.label}`.toLocaleLowerCase("pt-BR").includes(needle));
  }, [meals, query]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const openMeal = editing ? meals.find((meal) => meal.id === editing.id) ?? editing : null;

  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <Input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
          placeholder="Pesquisar"
          className="max-w-xs"
          aria-label="Pesquisar refeição"
        />
        <Button className={teal} onClick={() => setCreating(true)}>
          <Plus />
          Nova Refeição
        </Button>
      </div>
      <Table className="table-fixed text-xs">
        <TableHeader>
          <TableRow>
            <TableHead className="w-16 whitespace-normal">Código sequencial</TableHead>
            <TableHead className="whitespace-normal">Descrição da refeição</TableHead>
            <TableHead className="w-24 whitespace-normal">Hora da refeição</TableHead>
            <TableHead className="w-28 whitespace-normal">Refeição para pacientes?</TableHead>
            <TableHead className="w-32 whitespace-normal">Refeição para profissionais?</TableHead>
            <TableHead className="w-28 whitespace-normal">Duração da refeição (minutos)</TableHead>
            <TableHead className="w-28 text-right">Ação</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                Nenhuma refeição encontrada.
              </TableCell>
            </TableRow>
          ) : (
            rows.map((meal) => (
              <TableRow
                key={meal.id}
                data-state={selectedId === meal.id ? "selected" : undefined}
                className="data-[state=selected]:bg-muted"
                onClick={() => setSelectedId(meal.id)}
              >
                <TableCell className="tabular-nums">{meal.code}</TableCell>
                <TableCell className="truncate font-medium">{meal.label}</TableCell>
                <TableCell>{meal.servedAt || ""}</TableCell>
                <TableCell>{yesNo(meal.forPatients)}</TableCell>
                <TableCell>{yesNo(meal.forProfessionals)}</TableCell>
                <TableCell>{durationLabel(meal.durationMinutes)}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Editar ${meal.label}`}
                      onClick={() => {
                        setReadOnly(false);
                        setEditing(meal);
                      }}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Ver ${meal.label}`}
                      onClick={() => {
                        setReadOnly(true);
                        setEditing(meal);
                      }}
                    >
                      <Eye />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive"
                      aria-label={`Excluir ${meal.label}`}
                      onClick={() => setRemoving(meal)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      <div className="flex flex-wrap items-center justify-center gap-1 px-4 py-3">
        <Button size="sm" variant="ghost" disabled={current === 1} onClick={() => setPage(current - 1)}>
          Anterior
        </Button>
        {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
          <Button
            key={number}
            size="icon-sm"
            variant={number === current ? "default" : "ghost"}
            className={number === current ? teal : undefined}
            onClick={() => setPage(number)}
          >
            {number}
          </Button>
        ))}
        <Button size="sm" variant="ghost" disabled={current === pages} onClick={() => setPage(current + 1)}>
          Próximo
        </Button>
        <span className="ml-auto text-xs text-muted-foreground">Total: {filtered.length}</span>
      </div>

      <MealDialog
        meal={openMeal}
        readOnly={readOnly}
        catalog={meals.flatMap((meal) => meal.items)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      />
      <NewMealDialog open={creating} onOpenChange={setCreating} />
      <DeleteMealDialog meal={removing} onOpenChange={(open) => !open && setRemoving(null)} />
    </div>
  );
}

function MealDialog({
  meal,
  readOnly,
  catalog,
  onOpenChange,
}: {
  meal: RegistryMeal | null;
  readOnly: boolean;
  catalog: RegistryFood[];
  onOpenChange: (open: boolean) => void;
}) {
  const [tab, setTab] = useState<"geral" | "componentes">("geral");
  const [adding, setAdding] = useState(false);
  const [pending, startTransition] = useTransition();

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
    <Dialog
      open={meal != null}
      onOpenChange={(open) => {
        if (!open) {
          setTab("geral");
          setAdding(false);
        }
        onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{readOnly ? "Refeição" : "Editar Refeição"}</DialogTitle>
        </DialogHeader>
        {meal ? (
          <div className="grid gap-4">
            <div className="flex gap-6 border-b">
              <TabButton active={tab === "geral"} onClick={() => setTab("geral")}>
                Em geral
              </TabButton>
              <TabButton active={tab === "componentes"} onClick={() => setTab("componentes")} count={meal.items.length}>
                Componentes
              </TabButton>
            </div>
            {tab === "geral" ? (
              <form
                key={meal.id}
                className="grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  data.set("id", meal.id);
                  run(() => updateMealDetails(undefined, data), "Refeição atualizada.", () => onOpenChange(false));
                }}
              >
                <GeneralFields
                  meal={meal}
                  readOnly={readOnly}
                  description={meal.label}
                  servedAt={meal.servedAt}
                  duration={meal.durationMinutes == null ? "" : String(meal.durationMinutes)}
                  audience={meal.forProfessionals && !meal.forPatients ? "PROFESSIONAL" : "PATIENT"}
                  reportGroup={meal.reportGroup}
                  organization={meal.organization}
                  facility={meal.facility}
                />
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                    Cancelar
                  </Button>
                  {readOnly ? null : (
                    <Button type="submit" className={teal} disabled={pending}>
                      Enviar
                    </Button>
                  )}
                </DialogFooter>
              </form>
            ) : (
              <div className="grid gap-4">
                {readOnly ? null : (
                  <Button className={`w-full ${teal}`} onClick={() => setAdding((value) => !value)}>
                    <Plus />
                    Adicionar Componente
                  </Button>
                )}
                {adding && !readOnly ? (
                  <AddComponentForm
                    templateId={meal.id}
                    catalog={catalog.filter((item) => !meal.items.some((current) => current.name === item.name))}
                    pending={pending}
                    onCancel={() => setAdding(false)}
                    onAdd={(input) =>
                      run(
                        () => createMealItem(undefined, componentForm(meal.id, input)),
                        "Componente adicionado.",
                        () => setAdding(false),
                      )
                    }
                  />
                ) : null}
                <ComponentList
                  items={meal.items}
                  pending={pending}
                  readOnly={readOnly}
                  onDelete={(id) => run(() => deleteMealItem(id), "Componente excluído.")}
                />
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                    Cancelar
                  </Button>
                  {readOnly ? null : (
                    <Button type="button" className={teal} onClick={() => onOpenChange(false)}>
                      Enviar
                    </Button>
                  )}
                </DialogFooter>
              </div>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function componentForm(templateId: string, input: { name: string; description: string; quantity: string; unit: string }) {
  const data = new FormData();
  data.set("templateId", templateId);
  data.set("name", input.name);
  data.set("description", input.description);
  data.set("quantity", input.quantity);
  data.set("unit", input.unit);
  return data;
}

function TabButton({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count?: number;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`-mb-px flex items-center gap-2 border-b-2 px-1 pb-2 text-sm ${active ? "border-teal-500 text-teal-600" : "border-transparent text-muted-foreground"}`}
    >
      <span className={`size-2 rounded-full ${active ? "bg-teal-500" : "bg-transparent"}`} />
      {children}
      {count == null ? null : (
        <span className="rounded-full bg-teal-500 px-1.5 text-[10px] leading-4 text-white">{count}</span>
      )}
    </button>
  );
}

function GeneralFields({
  meal,
  readOnly,
  description,
  servedAt,
  duration,
  audience,
  reportGroup,
  organization,
  facility,
  weekday,
  service,
  onWeekday,
  onService,
}: {
  meal?: RegistryMeal | null;
  readOnly?: boolean;
  description: string;
  servedAt: string;
  duration: string;
  audience: "PATIENT" | "PROFESSIONAL";
  reportGroup: string;
  organization: string;
  facility: string;
  weekday?: Weekday;
  service?: MealService;
  onWeekday?: (value: Weekday) => void;
  onService?: (value: MealService) => void;
}) {
  return (
    <>
      {weekday && service && onWeekday && onService ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="weekday">Dia da semana</Label>
            <NativeSelect id="weekday" name="weekday" value={weekday} onChange={(event) => onWeekday(event.target.value as Weekday)}>
              {WEEKDAYS.map((day) => (
                <NativeSelectOption key={day} value={day}>
                  {WEEKDAY_LABELS[day]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="service">Serviço</Label>
            <NativeSelect
              id="service"
              name="service"
              value={service}
              onChange={(event) => onService(event.target.value as MealService)}
            >
              {RECIPE_SERVICES.map((item) => (
                <NativeSelectOption key={item} value={item}>
                  {MEAL_SERVICE_LABELS[item]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="description">Descrição da refeição</Label>
          <Input id="description" name="description" defaultValue={description} disabled={readOnly} required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="servedAt">Hora da refeição</Label>
          <Input id="servedAt" name="servedAt" type="time" defaultValue={servedAt} disabled={readOnly} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="durationMinutes">Duração da refeição (minutos)</Label>
          <Input id="durationMinutes" name="durationMinutes" inputMode="numeric" defaultValue={duration} disabled={readOnly} />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="reportGroup">Grupo no relatório de refeições servidas</Label>
        <Input id="reportGroup" name="reportGroup" defaultValue={reportGroup} disabled={readOnly} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="organization">Organização</Label>
          <Input id="organization" name="organization" defaultValue={organization} disabled={readOnly} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="facility">Recurso de Instalação</Label>
          <Input id="facility" name="facility" defaultValue={facility} disabled={readOnly} />
        </div>
      </div>
      <fieldset className="grid gap-2" disabled={readOnly}>
        <legend className="text-sm font-medium">
          Tipo de Refeição <span className="text-destructive">*</span>
        </legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="audience" value="PATIENT" defaultChecked={audience === "PATIENT"} disabled={readOnly} />
          Paciente
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="audience" value="PROFESSIONAL" defaultChecked={audience === "PROFESSIONAL"} disabled={readOnly} />
          Profissional
        </label>
      </fieldset>
      {meal ? <p className="text-xs text-muted-foreground">Código sequencial {meal.code}</p> : null}
    </>
  );
}

function AddComponentForm({
  templateId,
  catalog,
  pending,
  onCancel,
  onAdd,
}: {
  templateId: string;
  catalog: RegistryFood[];
  pending: boolean;
  onCancel: () => void;
  onAdd: (input: { name: string; description: string; quantity: string; unit: string }) => void;
}) {
  const unique = useMemo(() => {
    const seen = new Set<string>();
    return catalog.filter((item) => {
      if (seen.has(item.name)) return false;
      seen.add(item.name);
      return true;
    });
  }, [catalog]);
  const [choice, setChoice] = useState(unique[0]?.id ?? "novo");
  const selected = unique.find((item) => item.id === choice);

  return (
    <form
      key={templateId}
      className="grid gap-3 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const picked = unique.find((item) => item.id === String(data.get("itemId") ?? ""));
        onAdd({
          name: picked?.name ?? String(data.get("name") ?? ""),
          description: picked?.description ?? String(data.get("description") ?? ""),
          quantity: String(data.get("quantity") ?? picked?.quantity ?? "1"),
          unit: String(data.get("unit") ?? picked?.unit ?? "KG"),
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[1.4fr_0.8fr_0.8fr]">
        <div className="grid gap-1.5">
          <Label htmlFor="itemId">Lista de itens para refeições</Label>
          <NativeSelect
            id="itemId"
            name="itemId"
            value={choice}
            onChange={(event) => setChoice(event.target.value)}
          >
            {unique.map((item) => (
              <NativeSelectOption key={item.id} value={item.id}>
                {item.name}
                {item.description && item.description !== item.name ? ` - ${item.description}` : ""}
              </NativeSelectOption>
            ))}
            <NativeSelectOption value="novo">Novo alimento</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="component-quantity">Quantidade por porção</Label>
          <Input
            id="component-quantity"
            name="quantity"
            key={selected?.id ?? "novo"}
            defaultValue={selected?.quantity ?? "1"}
            inputMode="decimal"
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="component-unit">Unidade de Medida</Label>
          <NativeSelect id="component-unit" name="unit" key={`${selected?.id ?? "novo"}-unit`} defaultValue={selected?.unit ?? "KG"}>
            {UNITS.map((unit) => (
              <NativeSelectOption key={unit} value={unit}>
                {unit}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      {choice === "novo" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="component-name">Alimento</Label>
            <Input id="component-name" name="name" required />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="component-description">Descrição do componente</Label>
            <Input id="component-description" name="description" />
          </div>
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" className={teal} disabled={pending}>
          Adicionar
        </Button>
      </div>
    </form>
  );
}

function ComponentList({
  items,
  pending,
  readOnly,
  onDelete,
}: {
  items: RegistryFood[];
  pending: boolean;
  readOnly: boolean;
  onDelete: (id: string) => void;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhum componente nesta refeição.</p>;
  }
  return (
    <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border">
      {items.map((item) => (
        <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
          <span className="min-w-0 truncate">
            {item.name}
            <span className="text-muted-foreground">
              {" "}
              · {formatQuantity(item.quantity)} {item.unit}
            </span>
          </span>
          {readOnly ? null : (
            <Button size="icon-sm" variant="ghost" className="text-destructive" disabled={pending} onClick={() => onDelete(item.id)} aria-label={`Excluir ${item.name}`}>
              <Trash2 />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function NewMealDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [weekday, setWeekday] = useState<Weekday>("MONDAY");
  const [service, setService] = useState<MealService>("LUNCH");
  const [pending, startTransition] = useTransition();
  const description = `${MEAL_SERVICE_LABELS[service]} ${WEEKDAY_LABELS[weekday]}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Nova Refeição</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            startTransition(async () => {
              const result = await createMealTemplate(undefined, data);
              if (result?.error || result?.fieldErrors) {
                toast.error(result.error ?? Object.values(result.fieldErrors ?? {}).flat()[0] ?? "Não foi possível salvar.");
                return;
              }
              toast.success("Refeição cadastrada.");
              onOpenChange(false);
            });
          }}
        >
          <GeneralFields
            key={`${weekday}-${service}`}
            description={description}
            servedAt=""
            duration=""
            audience="PATIENT"
            reportGroup=""
            organization=""
            facility=""
            weekday={weekday}
            service={service}
            onWeekday={setWeekday}
            onService={setService}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" className={teal} disabled={pending}>
              Enviar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteMealDialog({ meal, onOpenChange }: { meal: RegistryMeal | null; onOpenChange: (open: boolean) => void }) {
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={meal != null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Excluir refeição</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {meal ? `${meal.label} sai da lista. Os cardápios já montados guardam a cópia dos alimentos.` : null}
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            className={teal}
            disabled={pending || !meal}
            onClick={() => {
              if (!meal) return;
              startTransition(async () => {
                const result = await setMealTemplateActive(meal.id, false);
                if (result?.error) {
                  toast.error(result.error);
                  return;
                }
                toast.success("Refeição excluída.");
                onOpenChange(false);
              });
            }}
          >
            Excluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
