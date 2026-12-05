import { useState } from "react";
import { POTION_PRICE } from "../../game/inventory/inventory";
import { formatMoney, RARITY_INFO, type Item } from "../../game/loot/items";
import { PotionIcon, Portrait } from "../art";
import { useGame, useSnapshot } from "../useGame";
import { ItemName, ItemTile, itemLines } from "./ItemBits";
import { Panel } from "./Panel";

function Row({ item, price, action, onAction, disabled }: { item: Item; price: number; action: string; onAction: () => void; disabled?: boolean }) {
  return (
    <div className="glass flex items-center gap-3 rounded-2xl p-2 pr-3">
      <ItemTile item={item} size={52} />
      <div className="min-w-0 flex-1">
        <ItemName item={item} className="block truncate text-sm" />
        <div className="truncate text-[11px] font-bold text-white/85">
          {RARITY_INFO[item.rarity].label} · {itemLines(item)[0]}
        </div>
      </div>
      <div className="flex flex-col items-center gap-1">
        <span className="text-base font-black text-white text-outline">{formatMoney(price)}</span>
        <button disabled={disabled} onClick={onAction} className="pill-blue px-5 py-1 text-sm active:scale-95 disabled:opacity-40" data-testid={`shop-${action.toLowerCase()}`}>
          {action}
        </button>
      </div>
    </div>
  );
}

export function ShopPanel({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const s = useSnapshot();
  const [tab, setTab] = useState<"sell" | "buy">("sell");
  const merchant = game.npcs.find((n) => n.role === "merchant")!;

  return (
    <Panel title="MERCADOR ZÉ" onClose={onClose} wide testId="panel-shop">
      <div className="mb-3 flex items-center gap-3">
        <div className="overflow-hidden rounded-2xl bg-white/20 ring-1 ring-white/50">
          <Portrait appearance={merchant.appearance} size={64} expression="happy" />
        </div>
        <p className="flex-1 text-sm font-bold text-white text-outline">“{merchant.greeting}”</p>
        <div className="rounded-full bg-white/20 px-3 py-1 text-sm font-black text-amber-100 ring-1 ring-white/50 text-outline">{formatMoney(s.coins)}</div>
      </div>
      <div className="mb-3 flex gap-2">
        {(["sell", "buy"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded-full py-1.5 text-sm font-black ${tab === t ? "pill-blue" : "bg-white/20 text-white ring-1 ring-white/50"}`}
          >
            {t === "sell" ? "VENDER" : "COMPRAR"}
          </button>
        ))}
      </div>
      {tab === "sell" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {s.items.length === 0 && <div className="col-span-2 py-6 text-center font-bold text-white/85 text-outline">Nada para vender. Derrote monstros para conseguir loot!</div>}
          {s.items.map((it) => (
            <Row key={it.uid} item={it} price={s.sellPrices[it.uid]} action="VENDER" onAction={() => game.sellItem(it.uid)} />
          ))}
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="glass flex items-center gap-3 rounded-2xl p-2 pr-3">
            <div className="flex h-[52px] w-[52px] items-center justify-center rounded-2xl bg-rose-400/30 ring-2 ring-rose-300">
              <PotionIcon size={40} />
            </div>
            <div className="flex-1">
              <div className="text-sm font-black text-rose-100 text-outline">Poção de Vida</div>
              <div className="text-[11px] font-bold text-white/85">Cura 45% da vida · você tem x{s.potions}</div>
            </div>
            <div className="flex flex-col items-center gap-1">
              <span className="text-base font-black text-white text-outline">{formatMoney(POTION_PRICE)}</span>
              <button disabled={s.coins < POTION_PRICE} onClick={() => game.buyPotion()} className="pill-blue px-5 py-1 text-sm disabled:opacity-40">
                COMPRAR
              </button>
            </div>
          </div>
          {game.shop.map((it) => (
            <Row key={it.uid} item={it} price={it.value} action="COMPRAR" disabled={s.coins < it.value} onAction={() => game.buyItem(it.uid)} />
          ))}
        </div>
      )}
    </Panel>
  );
}
