import { mainQuest, questDef, SIDE_QUESTS, type QuestDef } from "./defs";

export interface QuestState {
  id: string;
  progress: number[];
  status: "active" | "complete";
}

export interface QuestSave {
  mainIndex: number;
  active: QuestState[];
  done: string[];
  dailyDay: string | null;
  questDrops: string[];
}

/** Local calendar day (YYYY-MM-DD) so the daily quest rolls over at local midnight. */
const today = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export class QuestManager {
  mainIndex = 1;
  active: QuestState[] = [];
  done: string[] = [];
  dailyDay: string | null = null;
  /** Quest item tags already dropped in the world (avoid duplicates). */
  questDrops = new Set<string>();
  onComplete: ((def: QuestDef) => void) | null = null;

  start() {
    this.mainIndex = 1;
    this.active = [this.fresh(mainQuest(1).id)];
  }

  private fresh(id: string): QuestState {
    return { id, progress: questDef(id).objectives.map(() => 0), status: "active" };
  }

  get main(): QuestState | undefined {
    return this.active.find((q) => q.id.startsWith("main-"));
  }

  /** Quest shown in the HUD card: main quest first, else the first side quest. */
  tracked(): { def: QuestDef; state: QuestState } | null {
    const st = this.main ?? this.active[0];
    return st ? { def: questDef(st.id), state: st } : null;
  }

  isActiveMain(n: number) {
    return this.main?.id === `main-${n}`;
  }

  wantsTarget(kind: string) {
    return this.active.some((q) => {
      if (q.status !== "active") return false;
      return questDef(q.id).objectives.some((o, i) => o.type === "kill" && o.target === kind && q.progress[i] < o.count);
    });
  }

  /** True while an active quest still needs the given item tag and it isn't in the world yet. */
  needsQuestDrop(tag: string) {
    if (this.questDrops.has(tag)) return false;
    return this.active.some((q) =>
      questDef(q.id).objectives.some((o, i) => o.type === "collect" && o.tag === tag && q.progress[i] < o.count),
    );
  }

  killProgress(target: string): number {
    for (const q of this.active) {
      const def = questDef(q.id);
      const i = def.objectives.findIndex((o) => o.type === "kill" && o.target === target);
      if (i >= 0) return q.progress[i];
    }
    return 0;
  }

  onKill(kind: string) {
    this.bump((o) => o.type === "kill" && (o.target === kind || o.target === "any"));
  }

  onCollect(tag: string) {
    this.bump((o) => o.type === "collect" && o.tag === tag);
  }

  private bump(match: (o: QuestDef["objectives"][number]) => boolean) {
    for (const q of this.active) {
      if (q.status !== "active") continue;
      const def = questDef(q.id);
      let changed = false;
      def.objectives.forEach((o, i) => {
        if (match(o) && q.progress[i] < o.count) {
          q.progress[i]++;
          changed = true;
        }
      });
      if (changed && def.objectives.every((o, i) => q.progress[i] >= o.count)) {
        q.status = "complete";
        this.onComplete?.(def);
      }
    }
  }

  pendingClaims(): QuestDef[] {
    return this.active.filter((q) => q.status === "complete").map((q) => questDef(q.id));
  }

  /** Removes a completed quest and returns its definition so the game can grant rewards. */
  claim(id: string): QuestDef | null {
    const idx = this.active.findIndex((q) => q.id === id && q.status === "complete");
    if (idx < 0) return null;
    const def = questDef(id);
    this.active.splice(idx, 1);
    if (def.kind === "daily") this.dailyDay = today();
    else this.done.push(id);
    if (def.kind === "main") {
      this.mainIndex++;
      this.active.unshift(this.fresh(mainQuest(this.mainIndex).id));
    }
    return def;
  }

  availableFrom(giver: string): QuestDef[] {
    return SIDE_QUESTS.filter((q) => {
      if (q.giver !== giver) return false;
      if (this.active.some((a) => a.id === q.id)) return false;
      if (q.kind === "daily") return this.dailyDay !== today();
      return !this.done.includes(q.id);
    });
  }

  accept(id: string) {
    if (this.active.some((a) => a.id === id)) return;
    this.active.push(this.fresh(id));
  }

  serialize(): QuestSave {
    return {
      mainIndex: this.mainIndex,
      active: this.active,
      done: this.done,
      dailyDay: this.dailyDay,
      questDrops: [...this.questDrops],
    };
  }

  load(s: QuestSave) {
    this.mainIndex = s.mainIndex;
    this.active = s.active;
    this.done = s.done;
    this.dailyDay = s.dailyDay;
    this.questDrops = new Set(s.questDrops);
  }
}
