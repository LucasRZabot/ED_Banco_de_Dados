import type { Rarity } from "../loot/items";

export type Objective =
  | { type: "kill"; target: string; count: number; label: string }
  | { type: "collect"; tag: string; count: number; label: string };

export interface QuestReward {
  xp: number;
  coins: number;
  potions?: number;
  attrPoints?: number;
  item?: { minRarity: Rarity; level: number; label: string };
}

export interface QuestDef {
  id: string;
  kind: "main" | "side" | "daily";
  number?: number;
  title: string;
  description: string;
  objectives: Objective[];
  rewards: QuestReward;
  /** Monster kind used for the quest card icon. */
  icon: string;
  giver?: string;
  /** World x hint shown on the map. */
  hintX?: number;
}

const FIXED_MAIN: Omit<QuestDef, "id" | "kind" | "number">[] = [
  {
    title: "Primeiros Passos",
    description: "Slimes estão invadindo as planícies. Mostre do que é capaz.",
    objectives: [{ type: "kill", target: "slime", count: 5, label: "Derrote Slimes" }],
    rewards: { xp: 60, coins: 50, potions: 1 },
    icon: "slime",
    hintX: 1500,
  },
  {
    title: "Ameaça na Floresta",
    description: "Goblins saqueiam viajantes na floresta. Um deles carrega uma adaga incomum.",
    objectives: [
      { type: "kill", target: "goblin", count: 8, label: "Derrote Goblins" },
      { type: "collect", tag: "adaga_incomum", count: 1, label: "Adaga Incomum" },
    ],
    rewards: { xp: 220, coins: 80, attrPoints: 3 },
    icon: "goblin",
    hintX: 4600,
  },
  {
    title: "O Rei Gosmento",
    description: "No fim das planícies, um Rei Slime desperta. Derrote-o e reivindique seu baú.",
    objectives: [{ type: "kill", target: "reiSlime", count: 1, label: "Derrote o Rei Slime" }],
    rewards: { xp: 450, coins: 300, potions: 2, item: { minRarity: "raro", level: 8, label: "Baú Raro" } },
    icon: "reiSlime",
    hintX: 2950,
  },
  {
    title: "Ruínas Assombradas",
    description: "Esqueletos rondam as ruínas além da vila. Limpe o caminho.",
    objectives: [{ type: "kill", target: "esqueleto", count: 10, label: "Derrote Esqueletos" }],
    rewards: { xp: 900, coins: 400, potions: 2 },
    icon: "esqueleto",
    hintX: 9400,
  },
  {
    title: "O Cavaleiro Corrompido",
    description: "Um antigo protetor da vila foi corrompido. Liberte sua alma.",
    objectives: [{ type: "kill", target: "cavaleiro", count: 1, label: "Derrote o Cavaleiro" }],
    rewards: { xp: 1800, coins: 900, attrPoints: 3, item: { minRarity: "epico", level: 18, label: "Baú Épico" } },
    icon: "cavaleiro",
    hintX: 10000,
  },
  {
    title: "Uivos na Neve",
    description: "Lobos Sombrios descem das montanhas. Proteja a trilha.",
    objectives: [{ type: "kill", target: "lobo", count: 12, label: "Derrote Lobos Sombrios" }],
    rewards: { xp: 2600, coins: 1200, potions: 3 },
    icon: "lobo",
    hintX: 11500,
  },
  {
    title: "Fúria das Montanhas",
    description: "O Dragão das Montanhas acordou. Somente um herói pode enfrentá-lo.",
    objectives: [{ type: "kill", target: "dragao", count: 1, label: "Derrote o Dragão" }],
    rewards: {
      xp: 6000,
      coins: 3000,
      attrPoints: 5,
      item: { minRarity: "lendario", level: 28, label: "Baú Lendário" },
    },
    icon: "dragao",
    hintX: 13300,
  },
];

const ENDLESS_TARGETS = ["golem", "lobo", "esqueleto", "bandido"] as const;
const ENDLESS_LABEL: Record<(typeof ENDLESS_TARGETS)[number], string> = {
  golem: "Derrote Golems",
  lobo: "Derrote Lobos Sombrios",
  esqueleto: "Derrote Esqueletos",
  bandido: "Derrote Bandidos",
};

/** Main chain: fixed story quests, then procedurally scaling hunts. */
export function mainQuest(n: number): QuestDef {
  const fixed = FIXED_MAIN[n - 1];
  if (fixed) return { ...fixed, id: `main-${n}`, kind: "main", number: n };
  const k = n - FIXED_MAIN.length;
  const target = ENDLESS_TARGETS[k % ENDLESS_TARGETS.length];
  const count = 8 + k * 2;
  return {
    id: `main-${n}`,
    kind: "main",
    number: n,
    title: `Caçada Lendária ${k}`,
    description: "As terras de Ether nunca descansam. Novas ameaças surgem a cada dia.",
    objectives: [{ type: "kill", target, count, label: ENDLESS_LABEL[target] }],
    rewards: {
      xp: 4000 + k * 1500,
      coins: 1500 + k * 500,
      potions: 2,
      item: { minRarity: k % 2 === 0 ? "lendario" : "epico", level: 25 + k, label: "Baú da Caçada" },
    },
    icon: target,
    hintX: target === "golem" || target === "lobo" ? 12000 : 9500,
  };
}

export const SIDE_QUESTS: QuestDef[] = [
  {
    id: "daily-caca",
    kind: "daily",
    title: "Diária: Caça Livre",
    description: "A Caçadora Lia paga bem por qualquer ameaça abatida. Volte amanhã para mais.",
    objectives: [{ type: "kill", target: "any", count: 12, label: "Derrote monstros" }],
    rewards: { xp: 150, coins: 160, potions: 2 },
    icon: "lobo",
    giver: "lia",
  },
  {
    id: "side-gosma",
    kind: "side",
    title: "Gosma para Poções",
    description: "O alquimista Tomé precisa de gosma fresca. Derrote slimes nas planícies.",
    objectives: [{ type: "kill", target: "slime", count: 10, label: "Derrote Slimes" }],
    rewards: { xp: 120, coins: 90, potions: 3 },
    icon: "slime",
    giver: "tome",
    hintX: 1500,
  },
  {
    id: "side-ossos",
    kind: "side",
    title: "Ossos Inquietos",
    description: "Tomé quer estudar os esqueletos das ruínas. Traga-os ao descanso.",
    objectives: [{ type: "kill", target: "esqueleto", count: 6, label: "Derrote Esqueletos" }],
    rewards: { xp: 600, coins: 350, item: { minRarity: "raro", level: 14, label: "Relíquia Rara" } },
    icon: "esqueleto",
    giver: "tome",
    hintX: 9400,
  },
  {
    id: "side-bandidos",
    kind: "side",
    title: "Estrada Segura",
    description: "Bandidos atacam as caravanas da Ferreira Bia. Dê uma lição neles.",
    objectives: [{ type: "kill", target: "bandido", count: 6, label: "Derrote Bandidos" }],
    rewards: { xp: 380, coins: 260, attrPoints: 2 },
    icon: "bandido",
    giver: "bia",
    hintX: 5500,
  },
];

export function questDef(id: string): QuestDef {
  if (id.startsWith("main-")) return mainQuest(Number(id.slice(5)));
  const q = SIDE_QUESTS.find((s) => s.id === id);
  if (!q) throw new Error(`Missão desconhecida: ${id}`);
  return q;
}
