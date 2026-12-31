/**
 * Headless check for distance-based spawning and wild dragons. Not part of the app; run it ad hoc like bench-route.mjs:
 *   npm i --no-save playwright
 *   npm run build && npx vite preview --port 4173 &
 *   CHROME_PATH=/usr/bin/google-chrome node scripts/check-dragons.mjs "http://127.0.0.1:4173/?seed=1234" /tmp/shots
 * Prints one JSON report: spawn census near/far, dragon level gate, fight states and damage, kill drops.
 */
import { chromium } from "playwright";
import fs from "node:fs";

const URL = process.argv[2] ?? "http://127.0.0.1:4173/?seed=1234";
const OUT = process.argv[3] ?? "/tmp/ether-shots";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-renderer-backgrounding"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(URL);
await page.waitForTimeout(2500);
await page.getByText("GUERREIRO", { exact: true }).first().click();
await page.getByText(/TORNAR-SE/).click();
await page.waitForTimeout(3000);

const setup = (level) =>
  page.evaluate((level) => {
    const g = window.__game;
    const p = g.player;
    p.level = level;
    p.allocated.forca = level - 1;
    p.recompute(g.inventory, true);
    ["clareira", "ruinas", "pico"].forEach((id) => g.discovered.add(id));
    if (!window.__heal) {
      window.__dmg = [];
      const orig = g.damagePlayer.bind(g);
      g.damagePlayer = (amount, sx, sz, o) => {
        const ok = orig(amount, sx, sz, o);
        if (ok) window.__dmg.push({ t: g.time, amount: Math.round(amount), src: window.__dragon && !window.__dragon.dead ? window.__dragon.state : '-' });
        return ok;
      };
      window.__heal = setInterval(() => {
        if (window.__keepAlive) p.hp = Math.max(p.hp, p.stats.maxHp * 0.6);
        if (p.dead) g.respawn();
      }, 50);
    }
    window.__keepAlive = true;
  }, level);

const teleport = (x, z) =>
  page.evaluate(
    ([x, z]) => {
      const g = window.__game;
      const p = g.player;
      g.monsters = g.monsters.filter((m) => m.def.boss);
      p.x = x;
      p.z = z;
      p.y = 260;
      p.vx = p.vy = p.vz = 0;
    },
    [x, z],
  );

const census = () =>
  page.evaluate(() => {
    const g = window.__game;
    const p = g.player;
    const ms = g.monsters.filter((m) => !m.dead && !m.def.boss && Math.hypot(m.x - p.x, m.z - p.z) < 90);
    let packed = 0;
    for (const m of ms) if (ms.some((o) => o !== m && o.def.kind === m.def.kind && Math.hypot(o.x - m.x, o.z - m.z) < 8)) packed++;
    return {
      dist: Math.round(Math.hypot(p.x, p.z)),
      biome: g.getSnapshot().biome,
      count: ms.length,
      packed,
      sample: ms.slice(0, 8).map((m) => `${m.def.kind} Nv${m.level} hp${m.maxHp} dmg${m.damage} aggro×${m.aggroMult.toFixed(2)} cd×${m.cooldownMult.toFixed(2)}`),
    };
  });

const results = {};

// 1. Density near vs far
await setup(8);
await teleport(0, 190);
await page.waitForTimeout(14000);
results.plains = await census();
await setup(20);
await teleport(Math.sin(1.15) * 1350, Math.cos(1.15) * 1350);
await page.waitForTimeout(14000);
results.farMountains = await census();

// pack screenshot: face the biggest cluster
await page.evaluate(() => {
  const g = window.__game;
  const p = g.player;
  p.invulnT = 1e9;
  const ms = g.monsters.filter((m) => !m.dead && !m.def.elite);
  if (ms.length) {
    let best = ms[0];
    let bestN = 0;
    for (const m of ms) {
      const n = ms.filter((o) => Math.hypot(o.x - m.x, o.z - m.z) < 8).length;
      if (n > bestN) [best, bestN] = [m, n];
    }
    for (const m of ms) m.aggro = false;
    const yaw = Math.atan2(best.x - p.x, best.z - p.z);
    p.yaw = yaw;
    g.camYaw = yaw;
    g.camDist = 11;
    g.camPitch = 0.35;
  }
});
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/ether-dragao-grupo-distante.png` });

// 2. Gating: level 10 never sees wild dragons, level 20 does (natural spawner)
const forcedChecks = (n) =>
  page.evaluate(async (n) => {
    const g = window.__game;
    let seen = 0;
    for (let i = 0; i < n; i++) {
      g.dragonT = 0;
      g.dragonCooldownUntil = 0;
      await new Promise((r) => setTimeout(r, 60));
      seen = Math.max(seen, g.monsters.filter((m) => m.def.elite && !m.dead).length);
      if (seen) break;
    }
    return { seen, kinds: g.monsters.filter((m) => m.def.elite).map((m) => `${m.def.name} Nv${m.level} hp${m.maxHp} dmg${m.damage}`) };
  }, n);
await page.evaluate(() => (window.__game.player.invulnT = 0));
await page.evaluate(() => (window.__game.monsters = window.__game.monsters.filter((m) => !m.def.elite)));
await setup(10);
results.gateLevel10 = await forcedChecks(40);
await setup(20);
results.gateLevel20 = await forcedChecks(40);
results.nearVillageLevel20 = await (async () => {
  await teleport(0, 400);
  await page.waitForTimeout(5000);
  return forcedChecks(30);
})();

// 3. Fight: dragon in the mountains vs a level 20 warrior
await teleport(Math.sin(1.15) * 1200, Math.cos(1.15) * 1200);
await page.waitForTimeout(5000);
await page.evaluate(() => {
  const g = window.__game;
  g.monsters = g.monsters.filter((m) => m.def.boss);
  window.__dmg.length = 0;
  window.__states = [];
  const d = g.spawnDragon("dragaoNevado");
  window.__dragon = d;
  window.__track = setInterval(() => {
    const p = g.player;
    if (!d.dead && window.__states.at(-1) !== d.state) window.__states.push(d.state);
    if (window.__follow) {
      const yaw = Math.atan2(d.x - p.x, d.z - p.z);
      p.yaw = yaw;
    }
  }, 30);
  window.__follow = true;
});
const shotWhen = async (state, name, timeout = 30000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await page.evaluate(() => ({ st: window.__dragon.state, t: window.__dragon.stateT }));
    if (s.st === state && (state !== "breath" || s.t < 1.1)) {
      await page.screenshot({ path: `${OUT}/${name}` });
      return true;
    }
    await page.waitForTimeout(80);
  }
  return false;
};
results.shotBreath = await shotWhen("breath", "ether-dragao-sopro.png");
results.shotLand = await shotWhen("land", "ether-dragao-pouso.png");
await page.waitForTimeout(12000);
results.fight = await page.evaluate(() => {
  const g = window.__game;
  const d = window.__dragon;
  const snap = g.getSnapshot();
  return {
    states: [...new Set(window.__states)],
    hits: window.__dmg.length,
    damageSamples: window.__dmg.slice(0, 14).map((x) => `${x.src}:${x.amount}`),
    playerMaxHp: g.player.stats.maxHp,
    topBar: snap.boss,
    dragon: { name: d.def.name, level: d.level, hp: d.hp, maxHp: d.maxHp, damage: d.damage },
  };
});
// player fights back (melee during landing + scripted hits), then finish the dragon and check its drops
results.kill = await page.evaluate(async () => {
  const g = window.__game;
  const d = window.__dragon;
  const before = g.loot.length;
  let swings = 0;
  for (let i = 0; i < 400 && !d.dead; i++) {
    if (d.state === "land") {
      const p = g.player;
      p.x = d.x - Math.sin(p.yaw) * 2.5;
      p.z = d.z - Math.cos(p.yaw) * 2.5;
      g.tryAttack?.([Math.sin(p.yaw), Math.cos(p.yaw)]);
      swings++;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  const hpAfterMelee = d.hp;
  if (!d.dead) g.damageMonster(d, d.hp + 1, false, 0, 0, 0);
  await new Promise((r) => setTimeout(r, 300));
  const drops = g.loot.slice(before).map((l) => (l.item ? `${l.item.name} (${l.item.rarity})` : `${l.kind} ${l.amount}`));
  return { swings, hpAfterMelee, maxHp: d.maxHp, dead: d.dead, drops };
});
await page.evaluate(() => clearInterval(window.__track));
results.errors = errors;
console.log(JSON.stringify(results, null, 2));
await browser.close();
