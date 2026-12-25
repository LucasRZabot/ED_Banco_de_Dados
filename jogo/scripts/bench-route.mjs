/**
 * Frame-time benchmark: walks a fixed route (village -> plains -> forest) at 12 m/s and records real frame times.
 * Not part of the app or its dependencies; run it ad hoc with Playwright available:
 *   npm i --no-save playwright
 *   npm run build && npx vite preview --port 4173 &
 *   CHROME_PATH=/usr/bin/google-chrome node scripts/bench-route.mjs "http://127.0.0.1:4173/?seed=1234&res=1" label 40
 * Args: url label [seconds=40] [width=1280] [height=720] [mobile=0|1]. Prints one JSON line.
 * The route is time based (not frame based), so slow and fast runs cover the same ground.
 */
import { chromium } from "playwright";

const [, , url, label = "run", seconds = "40", width = "1280", height = "720", mobileArg = "0"] = process.argv;
if (!url) throw new Error("usage: bench-route.mjs <url> [label] [seconds] [width] [height] [mobile]");
const mobile = mobileArg === "1";

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-renderer-backgrounding"],
});
const ctx = await browser.newContext({ viewport: { width: +width, height: +height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1 });
const page = await ctx.newPage();
await page.goto(url);
await page.waitForTimeout(2500);
await page.getByText("GUERREIRO", { exact: true }).first().click();
await page.getByText(/TORNAR-SE/).click();
await page.waitForTimeout(4000);

const result = await page.evaluate(async (seconds) => {
  const game = window.__game;
  const scene = window.__scene;
  const route = [[0, 20], [180, 150], [330, 330], [330, 520], [520, 620], [700, 520], [820, 640]];
  const lengths = route.slice(1).map((p, i) => Math.hypot(p[0] - route[i][0], p[1] - route[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  const at = (d) => {
    d %= total;
    for (let i = 0; i < lengths.length; i++) {
      if (d <= lengths[i]) {
        const k = d / lengths[i];
        const a = route[i];
        const b = route[i + 1];
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, Math.atan2(b[0] - a[0], b[1] - a[1])];
      }
      d -= lengths[i];
    }
    return [route[0][0], route[0][1], 0];
  };
  game.player.invulnT = 1e9;
  if (scene.world.stats) scene.world.stats.maxGenMs = 0;
  const frames = [];
  const samples = [];
  const t0 = performance.now();
  let last = t0;
  let lastSample = t0;
  await new Promise((resolve) => {
    const tick = (now) => {
      frames.push(now - last);
      last = now;
      const [x, z, yaw] = at(((now - t0) / 1000) * 12);
      game.player.x = x;
      game.player.z = z;
      game.camYaw = yaw;
      game.monsters.length = 0;
      if (now - lastSample > 1000) {
        lastSample = now;
        samples.push(scene.stats());
      }
      if (now - t0 > seconds * 1000) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  frames.shift();
  const sorted = [...frames].sort((a, b) => a - b);
  const q = (f) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * f))];
  const mean = frames.reduce((a, b) => a + b, 0) / frames.length;
  const avg = (k) => samples.reduce((a, s) => a + s[k], 0) / samples.length;
  return {
    avgFps: +(1000 / mean).toFixed(1),
    p50ms: +q(0.5).toFixed(1),
    p95ms: +q(0.95).toFixed(1),
    p99ms: +q(0.99).toFixed(1),
    maxMs: +sorted[sorted.length - 1].toFixed(1),
    framesOver250ms: frames.filter((f) => f > 250).length,
    drawCalls: Math.round(avg("calls")),
    triangles: Math.round(avg("triangles")),
    chunks: Math.round(avg("chunks")),
    maxChunkGenMs: scene.world.stats?.maxGenMs ?? null,
    level: samples[samples.length - 1].level ?? null,
  };
}, +seconds);

console.log(JSON.stringify({ label, url, ...result }));
await browser.close();
