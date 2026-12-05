import type { ClassDef } from "./types";

const registry = new Map<string, ClassDef>();

/** Register a playable class. New classes only need a ClassDef and a call here. */
export function registerClass(def: ClassDef) {
  registry.set(def.id, def);
}

export function getClass(id: string): ClassDef {
  const def = registry.get(id);
  if (!def) throw new Error(`Classe desconhecida: ${id}`);
  return def;
}

export const hasClass = (id: string) => registry.has(id);
export const listSelectableClasses = () => [...registry.values()].filter((c) => c.selectable);
