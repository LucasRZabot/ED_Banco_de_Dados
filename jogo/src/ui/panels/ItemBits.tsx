import { abilityFor } from "../../game/loot/abilities";
import { RARITY_INFO, WEAPON_NAMES, type Item } from "../../game/loot/items";
import { ATTR_INFO, type AttrKey } from "../../game/stats/attributes";
import { ItemIcon } from "../art";

export function ItemTile({ item, selected, onClick, size = 56 }: { item: Item; selected?: boolean; onClick?: () => void; size?: number }) {
  const color = RARITY_INFO[item.rarity].color;
  return (
    <button
      onClick={onClick}
      className="relative flex items-center justify-center rounded-2xl transition active:scale-95"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 50% 40%, ${color}55, rgba(255,255,255,0.08) 70%)`,
        border: `2px solid ${color}`,
        boxShadow: selected ? `0 0 0 2px white, 0 0 18px ${color}` : `0 0 10px ${color}55`,
      }}
    >
      <ItemIcon item={item} size={size - 8} />
    </button>
  );
}

export function itemLines(item: Item): string[] {
  const lines: string[] = [];
  if (item.type === "weapon" && item.weaponType) lines.push(`${WEAPON_NAMES[item.weaponType]} · Dano x${(item.damageMult ?? 1).toFixed(2)}`);
  if (item.type === "armor") lines.push(`Armadura · +${item.hpBonus} Vida`);
  if (item.type === "trinket") lines.push("Acessório");
  for (const [k, v] of Object.entries(item.bonus ?? {})) if (v) lines.push(`+${v} ${ATTR_INFO[k as AttrKey].label}`);
  const ability = abilityFor(item);
  if (ability) lines.push(`Habilidade: ${ability.name}`);
  return lines;
}

export function ItemName({ item, className = "" }: { item: Item; className?: string }) {
  const info = RARITY_INFO[item.rarity];
  return (
    <span className={`font-black text-outline ${className}`} style={{ color: info.color }}>
      {item.name}
    </span>
  );
}
