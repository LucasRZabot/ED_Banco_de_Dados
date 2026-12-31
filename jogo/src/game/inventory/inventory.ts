import type { Item } from "../loot/items";
import { addAttributes, emptyAttributes, type Attributes } from "../stats/attributes";

export type EquipSlot = "weapon" | "armor" | "trinket";

export interface InventoryData {
  items: Item[];
  equipped: Partial<Record<EquipSlot, Item>>;
  coins: number;
  potions: number;
}

export class Inventory {
  static readonly CAPACITY = 24;
  items: Item[] = [];
  equipped: Partial<Record<EquipSlot, Item>> = {};
  coins = 0;
  potions = 3;

  get isFull() {
    return this.items.length >= Inventory.CAPACITY;
  }

  add(item: Item): boolean {
    if (this.isFull) return false;
    this.items.push(item);
    return true;
  }

  find(uid: string) {
    return this.items.find((i) => i.uid === uid);
  }

  remove(uid: string): Item | undefined {
    const idx = this.items.findIndex((i) => i.uid === uid);
    if (idx < 0) return undefined;
    return this.items.splice(idx, 1)[0];
  }

  equip(uid: string): Item | undefined {
    const item = this.remove(uid);
    if (!item) return undefined;
    const slot = item.type as EquipSlot;
    const prev = this.equipped[slot];
    this.equipped[slot] = item;
    if (prev) this.items.push(prev);
    return item;
  }

  unequip(slot: EquipSlot): boolean {
    const item = this.equipped[slot];
    if (!item || this.isFull) return false;
    delete this.equipped[slot];
    this.items.push(item);
    return true;
  }

  sell(uid: string): number {
    const item = this.remove(uid);
    if (!item) return 0;
    const price = sellPrice(item);
    this.coins += price;
    return price;
  }

  equipmentBonus(): { attrs: Attributes; hp: number; damageMult: number } {
    let attrs = emptyAttributes();
    let hp = 0;
    for (const it of Object.values(this.equipped)) {
      if (!it) continue;
      if (it.bonus) attrs = addAttributes(attrs, it.bonus);
      hp += it.hpBonus ?? 0;
    }
    return { attrs, hp, damageMult: this.equipped.weapon?.damageMult ?? 1 };
  }

  serialize(): InventoryData {
    return { items: this.items, equipped: this.equipped, coins: this.coins, potions: this.potions };
  }

  load(d: InventoryData) {
    this.items = d.items ?? [];
    this.equipped = d.equipped ?? {};
    this.coins = d.coins ?? 0;
    this.potions = d.potions ?? 3;
  }
}

export const sellPrice = (item: Item) => Math.max(1, Math.round(item.value * 0.6));
export { POTION_PRICE } from "../balance";
