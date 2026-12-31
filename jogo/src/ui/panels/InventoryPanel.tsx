import { useState } from "react";
import { Inventory, type EquipSlot } from "../../game/inventory/inventory";
import { abilityFor } from "../../game/loot/abilities";
import { formatMoney, RARITY_INFO, type Item } from "../../game/loot/items";
import { PotionIcon } from "../art";
import { useGame, useSnapshot } from "../useGame";
import { ItemName, ItemTile, itemLines } from "./ItemBits";
import { Panel } from "./Panel";

const SLOT_LABEL = { weapon: "ARMA", armor: "ARMADURA", trinket: "ACESSÓRIO" } as const;

export function InventoryPanel({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const s = useSnapshot();
  const [sel, setSel] = useState<string | null>(null);
  const selected: Item | undefined = s.items.find((i) => i.uid === sel) ?? Object.values(s.equipped).find((i) => i?.uid === sel);
  const isEquipped = !!selected && Object.values(s.equipped).some((i) => i?.uid === selected.uid);
  const canEquip = selected ? game.canEquip(selected) : false;
  const selectedAbility = selected ? abilityFor(selected) : null;
  const equippedSlot = selected
    ? ((Object.keys(s.equipped) as EquipSlot[]).find((slot) => s.equipped[slot]?.uid === selected.uid) ?? null)
    : null;
  const skillSnap = equippedSlot ? s.itemSkills[equippedSlot] : null;

  return (
    <Panel title="INVENTÁRIO" onClose={onClose} wide testId="panel-inventory">
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <div className="mb-2 flex items-center gap-2">
            {(Object.keys(SLOT_LABEL) as (keyof typeof SLOT_LABEL)[]).map((slot) => {
              const it = s.equipped[slot];
              return (
                <div key={slot} className="flex flex-col items-center gap-0.5">
                  {it ? (
                    <ItemTile item={it} size={54} selected={sel === it.uid} onClick={() => setSel(it.uid)} />
                  ) : (
                    <div className="h-[54px] w-[54px] rounded-2xl border-2 border-dashed border-white/50 bg-white/10" />
                  )}
                  <span className="text-[9px] font-black text-white text-outline">{SLOT_LABEL[slot]}</span>
                </div>
              );
            })}
            <div className="ml-auto flex flex-col items-end gap-1">
              <div className="flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 ring-1 ring-white/50">
                <PotionIcon size={22} />
                <span className="text-sm font-black text-white text-outline">x{s.potions}</span>
              </div>
              <div className="rounded-full bg-white/20 px-3 py-0.5 text-sm font-black text-amber-100 ring-1 ring-white/50 text-outline">{formatMoney(s.coins)}</div>
            </div>
          </div>
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
            {Array.from({ length: Inventory.CAPACITY }).map((_, i) => {
              const it = s.items[i];
              return it ? (
                <ItemTile key={it.uid} item={it} selected={sel === it.uid} onClick={() => setSel(it.uid)} />
              ) : (
                <div key={i} className="h-14 w-14 rounded-2xl bg-white/10 ring-1 ring-white/25" />
              );
            })}
          </div>
        </div>
        <div className="glass min-h-40 rounded-3xl p-3 sm:w-60">
          {selected ? (
            <div className="flex h-full flex-col">
              <ItemName item={selected} className="text-lg leading-tight" />
              <div className="text-xs font-extrabold" style={{ color: RARITY_INFO[selected.rarity].color }}>
                {RARITY_INFO[selected.rarity].label} · Nv {selected.level}
              </div>
              <ul className="mt-2 space-y-0.5 text-[12px] font-bold text-white text-outline">
                {itemLines(selected).map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              <div className="mt-2 text-xs font-bold text-amber-100 text-outline">Valor: {formatMoney(s.sellPrices[selected.uid] ?? selected.value * 0.6)}</div>
              {selected.questTag && <div className="mt-1 text-[11px] font-bold text-emerald-200">Item de missão</div>}
              {selectedAbility && (
                <div className="mt-2 rounded-2xl bg-white/15 px-2 py-1.5" data-testid="item-ability">
                  <div className="text-[11px] font-black text-amber-100 text-outline">HABILIDADE · {selectedAbility.name}</div>
                  <div className="text-[11px] font-bold text-white/90">{selectedAbility.description}</div>
                  <div className="text-[10px] font-bold text-white/80">
                    Recarga {selectedAbility.cooldown}s
                    {selectedAbility.manaCost ? ` · ${selectedAbility.manaCost} mana` : ""}
                    {selectedAbility.staminaCost ? ` · ${selectedAbility.staminaCost} estamina` : ""}
                  </div>
                </div>
              )}
              <div className="mt-auto pt-3">
                {isEquipped ? (
                  <div className="flex flex-col gap-2">
                    <div className="text-center text-xs font-black text-white/90">EQUIPADO</div>
                    {equippedSlot && selectedAbility && (
                      <button
                        data-testid="use-item-skill"
                        className="pill-blue w-full py-2 text-sm disabled:opacity-40"
                        disabled={!!skillSnap && skillSnap.cd > 0}
                        onClick={() => game.useItemSkill(equippedSlot)}
                      >
                        USAR {selectedAbility.name.toUpperCase()}
                      </button>
                    )}
                  </div>
                ) : canEquip ? (
                  <button data-testid="equip" className="pill-blue w-full py-2 text-sm" onClick={() => game.equip(selected.uid)}>
                    EQUIPAR
                  </button>
                ) : (
                  <div className="text-center text-[11px] font-bold text-rose-100 text-outline">Arma incompatível com sua classe — venda ao mercador.</div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-center text-sm font-bold text-white/85 text-outline">
              Toque em um item para ver detalhes.
              <br />
              Itens raros+ brilham no chão e precisam ser coletados com Interagir.
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}
