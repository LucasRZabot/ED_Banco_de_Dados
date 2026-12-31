import * as THREE from "three";
import { clamp, damp } from "../core/math";
import { SPD } from "../entities/monsterAI";
import type { LootDrop, Monster, Npc, Projectile } from "../entities/types";
import { Player } from "../entities/player";
import type { Game } from "../Game";
import { RARITY_INFO, type Rarity } from "../loot/items";
import { MONSTER_LOOKS } from "../render/monsters";
import { biomeAt, heightAt } from "../world/terrain";
import { CHUNK, getChunkProps, structures, type Prop } from "../world/props";
import { detectMobile } from "../core/mobile";
import type { BiomeId } from "../world/biomes";
import { buildDragon, buildGolem, DRAGON_LOOKS, buildSlime, buildWolf } from "./creatures";
import { IDLE_POSE, swapInModel, weaponModel, type Figure, type FigurePose } from "./figure";
import { buildHumanoid } from "./humanoid";
import { Overlay } from "./overlay";
import { atmosphereScale, DAY_SECONDS, dayClock, dayLight, lampGlowBoost, LIGHT_DIR, Sky, SUN_DIR, updateCelestial } from "./sky";
import type { PostFX } from "./post";
import { convertGlow, convertMaterials, FX, makeAlphaTexture, registerGlow, RENDER, setGlow, surface } from "./shaders";
import { tryMonsterFigure } from "./monsterModels";
import { METAL } from "./figure";
import type { ModelId } from "./externalModels";
import { CELL, GpuParticles } from "./particles";
import { PRESET_STEP, QUALITY_STEPS, type FxTier, type QualityPref } from "../settings";
import { DETAIL_LAYER, World3D, type ViewInfo } from "./World3D";

interface Ent {
  fig: Figure;
  shadow: THREE.Mesh;
  phase: number;
  key: string;
}

const FOG = "#c9e8f7";

interface Atmosphere {
  fog: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  sun: THREE.Color;
}

const atmos = (fog: string, hemiSky: string, hemiGround: string, sun: string): Atmosphere => ({
  fog: new THREE.Color(fog),
  hemiSky: new THREE.Color(hemiSky),
  hemiGround: new THREE.Color(hemiGround),
  sun: new THREE.Color(sun),
});

/** Haze, sky bounce and sunlight per biome; blended over a couple of seconds as the player crosses borders. */
const ATMOSPHERE: Record<BiomeId, Atmosphere> = {
  vila: atmos("#d2ebf4", "#e8f4ff", "#9ccb6c", "#fff0d0"),
  planicies: atmos(FOG, "#e4f2ff", "#92c466", "#fff1d2"),
  floresta: atmos("#7eb8b4", "#d5eef0", "#4f8f62", "#f4f0d8"),
  ruinas: atmos("#e8dcc2", "#f3ead8", "#b3a173", "#ffe6c0"),
  montanhas: atmos("#dde8f3", "#eef6ff", "#a9b6c6", "#fff6e8"),
};

/** Ambient GPU particles per biome: snow, falling leaves, floating pollen/dust motes (0..1 each). */
const AMBIENT: Record<BiomeId, [number, number, number]> = {
  vila: [0, 0.1, 0.6],
  planicies: [0, 0.15, 0.8],
  floresta: [0, 1, 0.5],
  ruinas: [0, 0.2, 0.7],
  montanhas: [1, 0, 0.1],
};

/** Dropped swords show a finer blade the rarer they are. */
const LOOT_SWORDS: Record<Rarity, ModelId> = { comum: "saber", incomum: "saber", raro: "katana", epico: "katana", lendario: "estoc" };

/** Sun shadow map per heavy tier: texture size and half extent (metres) of the area around the player it covers. */
const SHADOW: Record<FxTier, { size: number; extent: number }> = { 0: { size: 1024, extent: 30 }, 1: { size: 1024, extent: 30 }, 2: { size: 2048, extent: 44 } };

export interface SceneStats {
  fps: number;
  chunks: number;
  instances: number;
  calls: number;
  triangles: number;
  pixelRatio: number;
  mobile: boolean;
  quality: QualityPref;
  step: number;
  level: string;
  radius: number;
  genMs: number;
  maxGenMs: number;
}

/** True when WebGL is rendered on the CPU (SwiftShader, llvmpipe...), where frame cost scales with geometry and pixels. */
export function detectSoftwareRenderer(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|software|softpipe/i.test(name);
  } catch {
    return false;
  }
}

export { detectMobile } from "../core/mobile";

/** Blocking volume of a prop. Grass and flowers stay out of the camera test. */
function propVolume(p: Prop, hit: (x: number, z: number, r: number, y0: number, y1: number) => void) {
  const s = p.s;
  switch (p.kind) {
    case "oak":
      hit(p.x, p.z, 1.85 * s, p.y + 1.2, p.y + 4.8 * s);
      break;
    case "pine":
      hit(p.x, p.z, 1.7 * s, p.y + 0.8, p.y + 6.1 * s);
      break;
    case "rock":
      hit(p.x, p.z, 0.95 * s + 0.25, p.y, p.y + 1.35 * s);
      break;
    case "column":
      hit(p.x, p.z, 0.75 * s + 0.2, p.y, p.y + 4.2 * s);
      break;
    case "wall":
      hit(p.x, p.z, 1.7 * s + 0.2, p.y, p.y + 2.5 * s);
      break;
    case "barrel":
    case "crate":
      hit(p.x, p.z, 0.55 * s + 0.2, p.y, p.y + 1.15 * s);
      break;
    case "bush":
      hit(p.x, p.z, 0.7 * s, p.y, p.y + 1.05 * s);
      break;
    case "grass":
    case "flower":
      break;
  }
}

/**
 * Camera-arm fraction that keeps the segment from the player toward the camera outside a vertical cylinder.
 * The xz hit and the height slab are clipped together, so a ray that enters the trunk below the crown still counts
 * once it rises into the canopy. Returns null when the segment misses. A graze beside the player is ignored.
 */
function segmentCylinder(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, cx: number, cz: number, r: number, y0: number, y1: number): number | null {
  let tEnter = 0;
  let tExit = 1;
  const fx = ox - cx;
  const fz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-8) {
    if (fx * fx + fz * fz > r * r) return null;
  } else {
    const b = 2 * (fx * dx + fz * dz);
    const c = fx * fx + fz * fz - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const root = Math.sqrt(disc);
    const inv = 1 / (2 * a);
    tEnter = Math.max(tEnter, (-b - root) * inv);
    tExit = Math.min(tExit, (-b + root) * inv);
    if (tEnter > tExit) return null;
  }
  if (Math.abs(dy) < 1e-8) {
    if (oy < y0 || oy > y1) return null;
  } else {
    const ta = (y0 - oy) / dy;
    const tb = (y1 - oy) / dy;
    tEnter = Math.max(tEnter, Math.min(ta, tb));
    tExit = Math.min(tExit, Math.max(ta, tb));
    if (tEnter > tExit) return null;
  }
  if (tExit <= 0.08) return null;
  // Standing under a crown: if the camera is still inside, collapse; otherwise sit just past the exit.
  if (tEnter <= 0.08) return tExit >= 1 ? 0.16 : Math.min(1, tExit + 0.04);
  return Math.max(0.16, tEnter - 0.06);
}

/** Three.js presentation layer. It only reads the Game simulation; it never mutates it. */
export class Scene3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1600);
  readonly world: World3D;
  private sky = new Sky();
  private overlay: Overlay;
  private sun = new THREE.DirectionalLight("#fff1d2", 1.05);
  private hemi = new THREE.HemisphereLight("#e4f2ff", "#92c466", 1.2);
  private camPos = new THREE.Vector3();
  private camInit = false;
  /** 0..1 of the spring arm left after trees and props; eased so the pull-in does not snap. */
  private camArm = 1;
  private mobile: boolean;
  private software: boolean;
  private pixelRatio = 1;
  private forcedRes: number | null;
  private forcedView: number | null;
  private radius = 7;
  private step = 0;
  private appliedStep = -1;
  private pref: QualityPref = "auto";
  private shadowsOn = true;
  private settle = 3;
  private goodSecs = 0;
  private blockUpUntil = 0;
  private lastUp = 0;
  private lastReal = performance.now();
  private frameMs = 16;
  private width = 1;
  private height = 1;
  private t = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private fps = 60;
  private lastPlayerPos = new THREE.Vector3(1e9, 0, 0);
  private fx: FxTier = 0;
  private fxKey = "";
  private beamAlpha = makeAlphaTexture("beam");
  private particles: GpuParticles | null = null;
  private seenParticles = new WeakSet<object>();
  private dustT = 0;
  private ambientTarget = new THREE.Vector3();
  private pmrem: THREE.PMREMGenerator | null = null;
  private envScene: THREE.Scene | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envColor = new THREE.Color();
  private envSky = new THREE.Color();
  private envAt = 0;
  private envDay = 0;
  private post: PostFX | null = null;
  private postLoading = false;
  private disposed = false;
  private atmosInit = false;
  /** Unmodulated biome blend; the day cycle tints copies of these so night never feeds back into the lerp. */
  private biomeFog = new THREE.Color(FOG);
  private biomeHemiSky = new THREE.Color("#e4f2ff");
  private biomeHemiGround = new THREE.Color("#92c466");
  private biomeSun = new THREE.Color("#fff1d2");
  private sunQ = new THREE.Quaternion();
  private sunQInv = new THREE.Quaternion();
  private sunBasis = new THREE.Matrix4();
  private sunOrigin = new THREE.Vector3();
  private sunUp = new THREE.Vector3(0, 1, 0);

  private player: Ent | null = null;
  private npcs = new Map<string, Ent>();
  private monsters = new Map<string, Ent>();
  private lootMeshes = new Map<string, THREE.Object3D>();
  private projMeshes = new Map<string, THREE.Mesh>();
  private shadowGeo = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
  private shadowMat = new THREE.MeshBasicMaterial({ color: "#10200a", transparent: true, opacity: 0.32, depthWrite: false });
  private particleMesh: THREE.InstancedMesh;
  private rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private interactRing: THREE.Mesh;
  private shared: (THREE.BufferGeometry | THREE.Material)[] = [];
  private tmp = new THREE.Object3D();
  private v = new THREE.Vector3();
  private col = new THREE.Color();

  constructor(
    private game: Game,
    canvas: HTMLCanvasElement,
    overlayEl: HTMLElement,
  ) {
    THREE.ColorManagement.enabled = false;
    this.mobile = detectMobile();
    this.software = detectSoftwareRenderer();
    const q = new URLSearchParams(window.location.search);
    this.pref = game.settings.quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      // Médio/Alto anti-alias in post (FXAA/SMAA), so canvas MSAA is only worth it for the forward-rendered Auto.
      antialias: !this.mobile && !this.software && this.pref === "auto",
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.enabled = false;
    // Post renders several passes per frame; stats should count the whole frame, not only the last pass.
    this.renderer.info.autoReset = false;
    this.renderer.transmissionResolutionScale = 0.5;
    const forced = parseFloat(q.get("res") ?? "");
    this.forcedRes = Number.isFinite(forced) ? forced : null;
    this.forcedView = parseInt(q.get("view") ?? "", 10) || null;
    this.step = this.startStep();
    const st = QUALITY_STEPS[this.step];
    this.radius = this.forcedView ?? this.cap(st.radius, 5);
    this.pixelRatio = this.targetRatio(st.pixelRatio);
    this.renderer.setPixelRatio(this.pixelRatio);

    this.world = new World3D({
      radius: this.radius,
      grassRadius: this.cap(st.grassRadius, 2),
      grassDensity: st.grassDensity,
      lodNear: st.lodNear,
      budgetMs: this.mobile ? 3 : 5,
      maxPerFrame: this.mobile ? 1 : 2,
    });
    this.scene.add(this.world.group);
    this.scene.background = new THREE.Color(FOG);
    const far = this.radius * 32 - 10;
    const fog = new THREE.Fog(FOG, far * 0.38, far);
    this.scene.fog = fog;
    this.sky.horizon.value = fog.color;
    this.camera.far = 1800;
    this.camera.layers.enable(DETAIL_LAYER);
    this.sky.ground.value = this.hemi.groundColor;
    this.scene.add(this.sky.group, this.hemi, this.sun, this.sun.target);
    const sunCam = this.sun.shadow.camera;
    sunCam.near = 1;
    sunCam.far = 340;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.045;
    this.sun.shadow.radius = 1;
    this.sun.shadow.intensity = 0.6;
    this.syncSunBasis();
    this.sunQInv.copy(this.sunQ).invert();
    this.overlay = new Overlay(overlayEl);

    const pGeo = new THREE.IcosahedronGeometry(1, 0);
    const pMat = registerGlow(new THREE.MeshBasicMaterial({ color: "#ffffff" }), 1.7);
    this.shared.push(pGeo, pMat, this.shadowGeo, this.shadowMat);
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, 420);
    this.particleMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(420 * 3), 3);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = 0;
    this.scene.add(this.particleMesh);

    const ringGeo = new THREE.RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2);
    this.shared.push(ringGeo);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.rings.push({ mesh, mat });
      this.shared.push(mat);
    }
    const iMat = new THREE.MeshBasicMaterial({ color: "#ffe27a", transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    this.interactRing = new THREE.Mesh(ringGeo, iMat);
    this.interactRing.visible = false;
    this.scene.add(this.interactRing);
    this.shared.push(iMat);

    const p = game.player;
    this.applyStep(this.step, true);
    this.world.warm(p.x, p.z, this.mobile ? 2 : 3);
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(w: number, h: number) {
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h, this.pixelRatio);
    this.updateReflection();
    const canvas = this.renderer.domElement;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 72 : 58;
    this.camera.updateProjectionMatrix();
  }

  stats(): SceneStats {
    return {
      fps: Math.round(this.fps),
      chunks: this.world.stats.chunks,
      instances: this.world.stats.instances,
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      pixelRatio: this.pixelRatio,
      mobile: this.mobile,
      quality: this.pref,
      step: this.step,
      level: QUALITY_STEPS[this.step].label,
      radius: this.radius,
      genMs: this.world.stats.genMs,
      maxGenMs: this.world.stats.maxGenMs,
    };
  }

  // ------------------------------------------------------------------ figures

  private makeMonsterFigure(m: Monster): Figure {
    if (this.fx > 0) {
      const glb = tryMonsterFigure(m.def.kind);
      if (glb) return glb;
    }
    switch (m.def.kind) {
      case "slime":
        return buildSlime(false);
      case "reiSlime":
        return buildSlime(true);
      case "lobo":
        return buildWolf();
      case "golem":
        return buildGolem();
      case "dragao":
      case "dragaoNevado":
      case "dragaoRubro":
        return buildDragon(DRAGON_LOOKS[m.def.kind]);
      default:
        return buildHumanoid(MONSTER_LOOKS[m.def.kind], "#ff8a5a");
    }
  }

  private addEnt(fig: Figure, shadowSize: number, key: string): Ent {
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.scale.setScalar(shadowSize);
    shadow.renderOrder = 1;
    fig.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.scene.add(fig.root, shadow);
    return { fig, shadow, phase: Math.random() * 6, key };
  }

  private removeEnt(e: Ent) {
    this.scene.remove(e.fig.root, e.shadow);
    e.fig.dispose();
  }

  private syncPlayer() {
    const g = this.game;
    const p = g.player;
    if (!this.player || this.player.key !== p.classId) {
      if (this.player) this.removeEnt(this.player);
      this.player = this.addEnt(buildHumanoid(p.cls.appearance, p.cls.accent), 0.62, p.classId);
    }
    const e = this.player;
    const spd = Math.hypot(p.vx, p.vz);
    const a = p.cls.attack;
    const dur = a.duration / p.stats.attackSpeed;
    const pose: FigurePose = {
      ...IDLE_POSE,
      t: g.time,
      walk: p.walkPhase,
      speed: clamp(spd / (p.stats.speed / 36), 0, 1.1),
      airborne: !p.onGround && !p.dead,
      attack: p.attacking ? clamp(p.attackT / dur, 0, 1) : -1,
      ranged: a.kind === "projectile",
      roll: p.rolling ? 1 - p.rollT / Player.ROLL_TIME : -1,
      expression: p.expression(),
      flash: p.hurtT > 0.25 ? 1 : 0,
      dead: p.dead ? clamp(p.deadT / 0.8, 0, 1) : 0,
    };
    e.fig.update(pose);
    e.fig.root.position.set(p.x, p.y, p.z);
    e.fig.root.rotation.y = p.yaw;
    e.fig.root.visible = !(p.invulnT > 0 && !p.dead && !p.rolling && p.hurtT > 0 && Math.floor(g.time * 18) % 2 === 0);
    this.placeShadow(e, p.x, p.z, p.y, 1);
  }

  private placeShadow(e: Ent, x: number, z: number, y: number, scale: number) {
    const g = heightAt(x, z);
    e.shadow.visible = this.shadowsOn;
    e.shadow.position.set(x, g + 0.06, z);
    const h = Math.max(0, y - g);
    e.shadow.scale.setScalar(Math.max(0.2, scale * (1 - Math.min(0.6, h * 0.08))));
  }

  private syncNpcs() {
    const g = this.game;
    const seen = new Set<string>();
    for (const n of g.npcs) {
      seen.add(n.id);
      let e = this.npcs.get(n.id);
      if (!e) {
        e = this.addEnt(buildHumanoid(n.appearance, "#b48cff"), 0.6, n.id);
        this.npcs.set(n.id, e);
      }
      const near = Math.hypot(n.x - g.player.x, n.z - g.player.z) < 6;
      e.fig.update({ ...IDLE_POSE, t: g.time + e.phase, expression: near ? "happy" : "neutral" });
      const y = heightAt(n.x, n.z);
      e.fig.root.position.set(n.x, y, n.z);
      e.fig.root.rotation.y = n.yaw;
      this.placeShadow(e, n.x, n.z, y, 0.6);
    }
    for (const [id, e] of this.npcs) {
      if (!seen.has(id)) {
        this.removeEnt(e);
        this.npcs.delete(id);
      }
    }
  }

  private monsterPose(m: Monster, e: Ent, dt: number): FigurePose {
    const spd = Math.hypot(m.vx, m.vz);
    e.phase += spd * dt * 1.25;
    const heavy = m.def.ai === "heavy";
    let attack = -1;
    if (m.state === "windup") attack = 0.35 * clamp(1 - m.stateT / (heavy ? 0.8 : 0.42), 0, 1);
    else if (m.state === "strike") attack = 0.5;
    else if (m.state === "recover") attack = 0.85;
    else if (m.state === "charge") attack = m.stateT > 0.7 ? 0.3 : 0.55;
    return {
      ...IDLE_POSE,
      t: m.anim,
      walk: e.phase,
      speed: clamp(spd / Math.max(0.5, m.def.speed * SPD), 0, 1),
      airborne: !m.onGround && !m.def.flying,
      attack,
      expression: m.hitFlash > 0 ? "surprised" : "angry",
      flash: m.hitFlash > 0 ? 1 : 0,
      dead: m.dead ? clamp(1 - m.deathT / 0.6, 0, 1) : 0,
      squash: m.squash,
      state: m.state,
    };
  }

  private syncMonsters(dt: number) {
    const g = this.game;
    const seen = new Set<string>();
    for (const m of g.monsters) {
      seen.add(m.id);
      let e = this.monsters.get(m.id);
      if (!e) {
        e = this.addEnt(this.makeMonsterFigure(m), Math.max(0.6, m.radius * 1.15), m.id);
        this.monsters.set(m.id, e);
      }
      e.fig.update(this.monsterPose(m, e, dt));
      e.fig.root.position.set(m.x, m.y, m.z);
      e.fig.root.rotation.y = m.yaw;
      if (m.state === "dive") e.fig.root.rotation.x = 0;
      this.placeShadow(e, m.x, m.z, m.y, Math.max(0.6, m.radius * 1.15) * (m.dead ? 0.5 : 1));
    }
    for (const [id, e] of this.monsters) {
      if (!seen.has(id)) {
        this.removeEnt(e);
        this.monsters.delete(id);
      }
    }
  }

  // ------------------------------------------------------------------ loot / projectiles

  private makeLoot(l: LootDrop): THREE.Object3D {
    const o = new THREE.Group();
    if (l.kind === "coins") {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 10), registerGlow(surface(RENDER.level, { color: "#ffd23f", emissive: "#6a4a00" }, METAL), 1.25));
      m.rotation.x = Math.PI / 2;
      o.add(m);
    } else if (l.kind === "potion") {
      const red = surface(RENDER.level, { color: "#ff4d79", emissive: "#5a0f24" }, { roughness: 0.2, clearcoat: 1 });
      const glass = surface(RENDER.level, { color: "#f2f6ff" }, { roughness: 0.1, clearcoat: 1, iridescence: 0.4 });
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), red);
      b.position.y = -0.05;
      const n = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.18, 6), glass);
      n.position.y = 0.2;
      o.add(b, n);
    } else if (l.item) {
      const color = RARITY_INFO[l.item.rarity].color;
      if (l.chest) {
        const wood = surface(RENDER.level, { color: "#8a5a34" }, { roughness: 0.85, sheen: 0.3 });
        const gold = surface(RENDER.level, { color: "#ffd23f", emissive: color }, METAL);
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6), wood);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 8, 1, false, 0, Math.PI), wood);
        lid.rotation.z = Math.PI / 2;
        lid.rotation.y = Math.PI / 2;
        lid.position.y = 0.25;
        const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.05), gold);
        clasp.position.set(0, 0.2, 0.31);
        const chest = new THREE.Group();
        chest.add(body, lid, clasp);
        o.add(chest);
        o.scale.setScalar(1.3);
        swapInModel(chest, "chest", { y: -0.25, dispose: true });
      } else {
        const gem = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.28, 0),
          registerGlow(surface(RENDER.level, { color, emissive: color, emissiveIntensity: 0.55 }, { roughness: 0.15, metalness: 0.1, clearcoat: 1, iridescence: 0.8 }), 1.6),
        );
        gem.scale.set(1, 1.35, 1);
        const model = l.item.weaponType ? weaponModel(l.item.weaponType, LOOT_SWORDS[l.item.rarity]) : null;
        if (model) {
          const holder = new THREE.Group();
          holder.add(gem);
          holder.rotation.x = -Math.PI / 2;
          holder.position.y = -0.35;
          holder.scale.setScalar(0.75);
          gem.position.z = 0.45;
          o.add(holder);
          swapInModel(holder, model, { dispose: true });
        } else o.add(gem);
      }
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.3, 4, 8, 1, true),
        registerGlow(new THREE.MeshBasicMaterial({ color, alphaMap: this.beamAlpha, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending }), 2),
      );
      beam.position.y = 2;
      beam.name = "beam";
      o.add(beam);
    }
    o.traverse((c) => {
      if ((c as THREE.Mesh).isMesh && c.name !== "beam") c.castShadow = true;
    });
    this.scene.add(o);
    return o;
  }

  private disposeObject(o: THREE.Object3D) {
    this.scene.remove(o);
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        if (!m.userData.sharedModel) m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }

  private syncLoot() {
    const seen = new Set<string>();
    for (const l of this.game.loot) {
      seen.add(l.id);
      let o = this.lootMeshes.get(l.id);
      if (!o) {
        o = this.makeLoot(l);
        this.lootMeshes.set(l.id, o);
      }
      const bob = l.chest ? 0.2 : 0.3 + Math.sin(this.t * 3 + l.t) * 0.08;
      o.position.set(l.x, l.y + bob, l.z);
      o.rotation.y = l.chest ? 0 : this.t * 2 + l.t;
      const beam = o.getObjectByName("beam");
      if (beam) beam.rotation.y = -o.rotation.y;
    }
    for (const [id, o] of this.lootMeshes) {
      if (!seen.has(id)) {
        this.disposeObject(o);
        this.lootMeshes.delete(id);
      }
    }
  }

  private projGeos = {
    arrow: new THREE.CylinderGeometry(0.025, 0.025, 0.9, 5).rotateX(Math.PI / 2),
    orb: new THREE.IcosahedronGeometry(1, 1),
  };
  private projMats = new Map<string, THREE.MeshBasicMaterial>();

  private syncProjectiles() {
    const seen = new Set<string>();
    for (const pr of this.game.projectiles) {
      seen.add(pr.id);
      let m = this.projMeshes.get(pr.id);
      if (!m) {
        m = this.makeProjectile(pr);
        this.projMeshes.set(pr.id, m);
      }
      m.position.set(pr.x, pr.y, pr.z);
      if (pr.kind === "arrow") m.lookAt(pr.x + pr.vx, pr.y + pr.vy, pr.z + pr.vz);
      else m.scale.setScalar(pr.radius * (1 + Math.sin(this.t * 20) * 0.1));
    }
    for (const [id, m] of this.projMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(m);
        this.projMeshes.delete(id);
      }
    }
  }

  private makeProjectile(pr: Projectile): THREE.Mesh {
    let mat = this.projMats.get(pr.color);
    if (!mat) {
      mat = registerGlow(new THREE.MeshBasicMaterial({ color: pr.color }), pr.kind === "arrow" ? 1 : 2.4);
      this.projMats.set(pr.color, mat);
    }
    const m = new THREE.Mesh(pr.kind === "arrow" ? this.projGeos.arrow : this.projGeos.orb, mat);
    if (pr.kind !== "arrow") m.scale.setScalar(pr.radius);
    this.scene.add(m);
    return m;
  }

  // ------------------------------------------------------------------ particles

  private syncParticles() {
    const parts = this.game.particles;
    let n = 0;
    let r = 0;
    for (const pt of parts) {
      if (pt.shape === "ring") {
        if (r < this.rings.length) {
          const ring = this.rings[r++];
          const k = 1 - pt.life / pt.max;
          ring.mesh.visible = true;
          ring.mesh.position.set(pt.x, pt.y, pt.z);
          ring.mesh.scale.setScalar(0.6 + k * 5);
          ring.mat.color.set(pt.color);
          ring.mat.opacity = 0.8 * (1 - k);
        }
        continue;
      }
      if (n >= 420) continue;
      const k = pt.life / pt.max;
      this.tmp.position.set(pt.x, pt.y, pt.z);
      this.tmp.scale.setScalar(pt.size * (0.4 + k * 0.8));
      this.tmp.rotation.set(pt.x * 3, pt.y * 3, 0);
      this.tmp.updateMatrix();
      this.particleMesh.setMatrixAt(n, this.tmp.matrix);
      this.col.set(pt.color);
      this.particleMesh.setColorAt(n, this.col);
      n++;
    }
    for (; r < this.rings.length; r++) this.rings[r].mesh.visible = false;
    this.particleMesh.count = n;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  private syncInteractRing() {
    const it = this.game.interaction;
    let target: { x: number; z: number; y: number } | null = null;
    if (it?.kind === "loot") {
      const l = this.game.loot.find((o) => o.id === it.targetId);
      if (l) target = { x: l.x, z: l.z, y: heightAt(l.x, l.z) };
    } else if (it) {
      const n: Npc | undefined = this.game.npcs.find((o) => o.id === it.targetId);
      if (n) target = { x: n.x, z: n.z, y: heightAt(n.x, n.z) };
    }
    const ring = this.interactRing;
    ring.visible = !!target && !this.game.paused;
    if (target) {
      ring.position.set(target.x, target.y + 0.08, target.z);
      ring.scale.setScalar(1.1 + Math.sin(this.t * 5) * 0.12);
    }
  }

  // ------------------------------------------------------------------ camera

  private updateCamera(dt: number) {
    const g = this.game;
    const p = g.player;
    const yaw = g.camYaw;
    const pitch = g.camPitch;
    const dist = g.camDist;
    const tx = p.x;
    const ty = p.y + (g.mode === "playing" ? 1.5 : 1.3);
    const tz = p.z;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const cp = Math.cos(pitch);
    const dx = -fx * cp * dist;
    const dz = -fz * cp * dist;
    const dy = Math.sin(pitch) * dist + 0.4;

    // Pull the camera in when terrain, a tree canopy or a prop collider sits between it and the player.
    let k = 1;
    for (let i = 1; i <= 8; i++) {
      const s = i / 8;
      const x = tx + dx * s;
      const z = tz + dz * s;
      const y = ty + dy * s;
      if (heightAt(x, z) + 0.45 > y) {
        k = Math.max(0.12, (i - 1) / 8);
        break;
      }
    }
    k = Math.min(k, this.cameraClearance(tx, ty, tz, dx, dy, dz));
    const armRate = k < this.camArm ? 16 : 5;
    this.camArm += (k - this.camArm) * damp(armRate, dt);
    if (Math.abs(k - this.camArm) < 0.01) this.camArm = k;
    const desired = this.v.set(tx + dx * this.camArm, ty + dy * this.camArm, tz + dz * this.camArm);
    const gy = Math.max(heightAt(desired.x, desired.z), 0) + 0.7;
    if (desired.y < gy) desired.y = gy;
    if (!this.camInit) {
      this.camPos.copy(desired);
      this.camInit = true;
    }
    const rate = g.mode === "playing" ? 12 : 4;
    this.camPos.lerp(desired, damp(rate, dt));
    if (this.camPos.distanceTo(desired) > 40) this.camPos.copy(desired);
    const shake = g.shakeAmt * 0.012;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * shake, this.camPos.y + (Math.random() - 0.5) * shake, this.camPos.z);
    this.camera.lookAt(tx, ty + 0.1, tz);
    this.camera.updateMatrixWorld();
  }

  /**
   * Fraction of the camera arm that stays clear of nearby trees and props.
   * Trees are tested as canopy cylinders, wider than the trunk, because the crown is what covers the lens.
   * Only the chunks around the player are scanned, so the cost stays flat on a phone.
   */
  private cameraClearance(tx: number, ty: number, tz: number, dx: number, dy: number, dz: number): number {
    let best = 1;
    const hit = (x: number, z: number, r: number, y0: number, y1: number) => {
      const t = segmentCylinder(tx, ty, tz, dx, dy, dz, x, z, r, y0, y1);
      if (t !== null && t < best) best = t;
    };
    const cx = Math.floor(tx / CHUNK);
    const cz = Math.floor(tz / CHUNK);
    for (let iz = -1; iz <= 1; iz++) {
      for (let ix = -1; ix <= 1; ix++) {
        const chunk = getChunkProps(cx + ix, cz + iz);
        for (const p of chunk.props) propVolume(p, hit);
      }
    }
    for (const c of structures().colliders) hit(c.x, c.z, c.r + 0.4, heightAt(c.x, c.z), heightAt(c.x, c.z) + 5.5);
    return Math.max(0.16, best);
  }

  // ------------------------------------------------------------------ frame

  frame(dt: number) {
    this.t += dt;
    dayClock.value = (dayClock.value + dt / DAY_SECONDS) % 1;
    updateCelestial(dayClock.value);
    this.renderer.info.reset();
    const g = this.game;
    const p = g.player;

    const moved = Math.hypot(p.x - this.lastPlayerPos.x, p.z - this.lastPlayerPos.z);
    if (moved > 120) this.world.warm(p.x, p.z, 2);
    this.lastPlayerPos.set(p.x, p.y, p.z);

    this.world.update(p.x, p.z, this.t, this.viewInfo());
    this.syncPlayer();
    this.syncNpcs();
    this.syncMonsters(dt);
    this.syncLoot();
    this.syncProjectiles();
    this.syncParticles();
    this.syncInteractRing();
    this.updateCamera(dt);
    this.emitGpuParticles(dt);

    FX.time.value = this.t;
    this.updateAtmosphere(dt);
    this.sky.update(this.camera.position, this.t);
    this.placeSun(p.x, p.y, p.z);
    if (this.fx > 0) this.refreshEnvironment();

    this.overlay.update(g, this.camera, this.width, this.height, this.t);
    FX.encode.value = this.fx > 0 && !this.post ? 1 : 0;
    if (this.post && this.fx > 0) this.post.render(dt, g.camDist + 1.5);
    else this.renderer.render(this.scene, this.camera);
    const now = performance.now();
    this.frameMs = Math.min(1000, now - this.lastReal);
    this.trackPerformance(this.frameMs / 1000);
    this.lastReal = now;
    this.syncPreference();
    this.applyDayLighting();
  }

  /**
   * Auto/Baixo keep the original display-space path. Médio/Alto turn colour management on and encode the canvas as
   * sRGB, so GLB and terrain textures light correctly. Existing material colours are converted in place; figures are
   * rebuilt afterwards and pick up the new pipeline.
   */
  private setColorPipeline(linear: boolean) {
    if (THREE.ColorManagement.enabled === linear && this.renderer.outputColorSpace === (linear ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace)) return;
    THREE.ColorManagement.enabled = linear;
    this.renderer.outputColorSpace = linear ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
    FX.linear.value = linear ? 1 : 0;
    const colors: THREE.Color[] = [
      (this.scene.fog as THREE.Fog).color,
      this.scene.background as THREE.Color,
      this.hemi.color,
      this.hemi.groundColor,
      this.sun.color,
      this.biomeFog,
      this.biomeHemiSky,
      this.biomeHemiGround,
      this.biomeSun,
    ];
    for (const c of colors) {
      if (linear) c.convertSRGBToLinear();
      else c.convertLinearToSRGB();
    }
    for (const a of Object.values(ATMOSPHERE)) {
      for (const c of [a.fog, a.hemiSky, a.hemiGround, a.sun]) {
        if (linear) c.convertSRGBToLinear();
        else c.convertLinearToSRGB();
      }
    }
    convertGlow(linear);
    convertMaterials([this.scene], linear, this.shared.filter((s): s is THREE.Material => !!(s as THREE.Material).isMaterial));
    this.sky.setLinear(linear);
    this.atmosInit = false;
  }

  private updateAtmosphere(dt: number) {
    const p = this.game.player;
    const a = ATMOSPHERE[biomeAt(p.x, p.z)];
    const k = this.atmosInit ? damp(0.8, dt) : 1;
    this.atmosInit = true;
    this.biomeFog.lerp(a.fog, k);
    this.biomeHemiSky.lerp(a.hemiSky, k);
    this.biomeHemiGround.lerp(a.hemiGround, k);
    this.biomeSun.lerp(a.sun, k);
    const fog = (this.scene.fog as THREE.Fog).color;
    fog.copy(this.biomeFog);
    (this.scene.background as THREE.Color).copy(fog);
    this.hemi.color.copy(this.biomeHemiSky);
    this.hemi.groundColor.copy(this.biomeHemiGround);
    this.sun.color.copy(this.biomeSun);
    this.modulateAtmosphere();
    FX.sky.value.copy(fog).lerp(this.hemi.color, 0.35);
    FX.rim.value.copy(this.hemi.color).lerp(this.sun.color, 0.5);
    if (this.particles) {
      const am = AMBIENT[biomeAt(p.x, p.z)];
      this.particles.amount.lerp(this.ambientTarget.set(am[0], am[1], am[2]), k);
    }
  }

  /**
   * Image-based lighting baked from the procedural sky (with a ground-coloured lower hemisphere) into a PMREM.
   * Rebuilt on a spaced interval so Médio/Alto do not pay a PMREM bake every frame as the day turns.
   */
  private refreshEnvironment(force = false) {
    const fog = (this.scene.fog as THREE.Fog).color;
    const drift = Math.abs(fog.r - this.envColor.r) + Math.abs(fog.g - this.envColor.g) + Math.abs(fog.b - this.envColor.b);
    const skyDrift =
      Math.abs(this.hemi.color.r - this.envSky.r) + Math.abs(this.hemi.color.g - this.envSky.g) + Math.abs(this.hemi.color.b - this.envSky.b);
    const dayDrift = Math.min(Math.abs(dayClock.value - this.envDay), 1 - Math.abs(dayClock.value - this.envDay));
    const wait = this.mobile ? 8 : 6;
    if (!force && this.t - this.envAt < wait) return;
    if (!force && drift < 0.03 && skyDrift < 0.04 && dayDrift < 0.012) return;
    if (!this.pmrem) {
      this.pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envScene = new THREE.Scene();
      this.envScene.add(this.sky.envDome());
    }
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene!, 0.04, 1, 2000);
    old?.dispose();
    this.envColor.copy(fog);
    this.envSky.copy(this.hemi.color);
    this.envAt = this.t;
    this.envDay = dayClock.value;
    this.scene.environment = this.envRT.texture;
  }

  /** GPU particles: sparks for every game burst, glowing trails behind magic, dust under running feet. */
  private emitGpuParticles(dt: number) {
    const ps = this.particles;
    if (!ps || this.fx === 0) return;
    for (const pt of this.game.particles) {
      if (this.seenParticles.has(pt)) continue;
      this.seenParticles.add(pt);
      if (pt.shape === "ring") continue;
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 4;
      ps.emit(true, CELL.spark, pt.x, pt.y, pt.z, Math.cos(a) * sp, 2 + Math.random() * 4, Math.sin(a) * sp, 0.45 + Math.random() * 0.35, 0.3, pt.color, 9, (Math.random() - 0.5) * 10);
    }
    for (const pr of this.game.projectiles) {
      if (pr.kind === "arrow") continue;
      const j = () => (Math.random() - 0.5) * 0.6;
      ps.emit(true, CELL.dot, pr.x + j() * 0.4, pr.y + j() * 0.4, pr.z + j() * 0.4, j(), j() + 0.3, j(), 0.4, pr.radius * 2.4, pr.color, -0.4);
    }
    const p = this.game.player;
    if (p.onGround && Math.hypot(p.vx, p.vz) > 4) {
      this.dustT += dt;
      while (this.dustT > 0.07) {
        this.dustT -= 0.07;
        const j = () => (Math.random() - 0.5) * 0.5;
        ps.emit(false, CELL.dot, p.x + j(), heightAt(p.x, p.z) + 0.15, p.z + j(), j() - p.vx * 0.05, 0.5 + Math.random() * 0.4, j() - p.vz * 0.05, 0.7, 0.55, "#e6dcc0", -0.25);
      }
    }
    ps.update(this.camera.position);
  }

  /** Characters and loot pick their material model when built, so a material-level change rebuilds them. */
  private rebuildFigures() {
    if (this.player) this.removeEnt(this.player);
    this.player = null;
    this.npcs.forEach((e) => this.removeEnt(e));
    this.npcs.clear();
    this.monsters.forEach((e) => this.removeEnt(e));
    this.monsters.clear();
    this.lootMeshes.forEach((o) => this.disposeObject(o));
    this.lootMeshes.clear();
  }

  private updateReflection() {
    const s = this.game.settings;
    const scale = this.fx > 0 && s.reflections ? (this.fx === 2 ? 0.5 : 0.3) : 0;
    this.world.setReflection(scale, this.width * this.pixelRatio, this.height * this.pixelRatio, this.scene.fog as THREE.Fog, LIGHT_DIR);
  }

  /** Orients the shadow snap basis to the current key light (sun or moon). */
  private syncSunBasis() {
    this.sunQ.setFromRotationMatrix(this.sunBasis.lookAt(LIGHT_DIR, this.sunOrigin, this.sunUp));
    this.sunQInv.copy(this.sunQ).invert();
  }

  /** Keeps the sun's shadow box centred on the player, snapped to whole shadow texels so edges do not shimmer. */
  private placeSun(x: number, y: number, z: number) {
    this.syncSunBasis();
    const c = this.v.set(x, y, z);
    if (this.fx > 0) {
      const texel = (SHADOW[this.fx].extent * 2) / SHADOW[this.fx].size;
      c.applyQuaternion(this.sunQInv);
      c.x = Math.round(c.x / texel) * texel;
      c.y = Math.round(c.y / texel) * texel;
      c.applyQuaternion(this.sunQ);
    }
    this.sun.target.position.copy(c);
    this.sun.position.copy(LIGHT_DIR).multiplyScalar(160).add(c);
    this.sun.target.updateMatrixWorld();
  }

  /**
   * Tints the already-blended biome fog, bounce and sunlight. Multipliers keep the Floresta Sussurrante blue-green
   * instead of replacing it with a generic night swatch.
   */
  private modulateAtmosphere() {
    const s = atmosphereScale();
    const fog = (this.scene.fog as THREE.Fog).color;
    fog.setRGB(fog.r * s.r, fog.g * s.g, fog.b * s.b);
    (this.scene.background as THREE.Color).copy(fog);
    this.hemi.color.setRGB(this.hemi.color.r * s.r, this.hemi.color.g * s.g, this.hemi.color.b * s.b);
    const ground = 0.62 + 0.38 * ((s.r + s.g + s.b) / 3);
    this.hemi.groundColor.setRGB(this.hemi.groundColor.r * ground, this.hemi.groundColor.g * ground, this.hemi.groundColor.b * ground);
    this.sun.color.setRGB(this.sun.color.r * Math.min(1.15, s.r + 0.12), this.sun.color.g * s.g, this.sun.color.b * Math.min(1.05, s.b + 0.08));
    this.sky.horizon.value = fog;
    this.applyDayLighting();
  }

  /** Hemisphere stays high at night; windows, lamps and IBL follow the clock. */
  private applyDayLighting() {
    const L = dayLight();
    this.sun.intensity = L.sun;
    this.hemi.intensity = (this.fx > 0 ? 0.45 : 1.2) * L.hemi;
    this.sun.shadow.intensity = L.shadow;
    if (this.fx > 0) this.scene.environmentIntensity = L.env;
    FX.windowGlow.value = (this.fx > 0 ? 1.5 : 0.35) * lampGlowBoost();
  }

  /**
   * Heavy effects, all keyed to the quality tier (Auto always stays on tier 0): PBR/Physical materials with sky IBL,
   * real-time sun shadows, HDR bloom + ACES, AA, SSAO (Alto), GPU particles, alpha-tested grass, planar reflections,
   * god rays, motion blur and outlines (the last four also follow the options toggles).
   */
  private applyFx(tier: FxTier) {
    const s = this.game.settings;
    const key = `${tier}|${s.outlines}|${s.motionBlur}|${s.volumetric}|${s.reflections}`;
    if (key === this.fxKey) return;
    this.fxKey = key;
    this.fx = tier;
    const heavy = tier > 0;
    this.setColorPipeline(heavy);
    this.renderer.shadowMap.enabled = heavy;
    this.sun.castShadow = heavy;
    if (heavy) {
      const cfg = SHADOW[tier];
      const cam = this.sun.shadow.camera;
      cam.left = cam.bottom = -cfg.extent;
      cam.right = cam.top = cfg.extent;
      cam.updateProjectionMatrix();
      if (this.sun.shadow.mapSize.x !== cfg.size) {
        this.sun.shadow.mapSize.set(cfg.size, cfg.size);
        this.sun.shadow.map?.dispose();
        this.sun.shadow.map = null;
      }
    }
    this.world.setShadowTier(tier);
    this.world.setLevel(tier);
    if (RENDER.level !== tier) {
      RENDER.level = tier;
      this.rebuildFigures();
    }
    this.shadowMat.opacity = heavy ? 0.18 : 0.32;
    FX.sparkle.value = heavy ? 1 : 0;
    setGlow(heavy);
    // With IBL the sky dome provides the ambient term; the hemisphere light only keeps a little directional bounce.
    this.hemi.intensity = heavy ? 0.45 : 1.2;
    this.scene.environmentIntensity = 0.5;
    if (heavy) this.refreshEnvironment(true);
    else this.scene.environment = null;
    if (heavy && !this.particles) {
      this.particles = new GpuParticles(DETAIL_LAYER);
      this.scene.add(this.particles.group);
    }
    this.particles?.setDensity(tier === 2 ? 1600 : tier === 1 ? 800 : 0);
    this.updateReflection();
    if (heavy) this.post ? this.post.setTier(tier, s) : this.loadPost();
  }

  /** The post stack is its own chunk: Auto/Baixo never download it; until it arrives the frame renders forward. */
  private loadPost() {
    if (this.postLoading) return;
    this.postLoading = true;
    import("./post").then(({ PostFX }) => {
      if (this.disposed) return;
      this.post = new PostFX(this.renderer, this.scene, this.camera, SUN_DIR);
      this.post.setSize(this.width, this.height, this.pixelRatio);
      this.post.setTier(this.fx, this.game.settings);
    });
  }

  private fxFor(step: number): FxTier {
    if (this.pref === "auto") return 0;
    const fx = QUALITY_STEPS[step].fx;
    return this.mobile ? (Math.min(fx, 1) as FxTier) : fx;
  }

  private viewInfo(): ViewInfo {
    const f = this.v.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const l = Math.hypot(f.x, f.z) || 1;
    const halfFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * this.camera.aspect);
    return { x: this.camera.position.x, z: this.camera.position.z, fx: f.x / l, fz: f.z / l, halfFov, frameMs: this.frameMs };
  }

  /** Caps a value on small screens; unchanged on desktop. */
  private cap(v: number, mobileMax: number) {
    return this.mobile ? Math.min(v, mobileMax) : v;
  }

  private targetRatio(stepRatio: number) {
    if (this.forcedRes !== null) return this.forcedRes;
    return Math.min(window.devicePixelRatio || 1, stepRatio, this.mobile ? 1.5 : 99);
  }

  /** Ladder rung the current preference starts from. Auto begins conservative on slow targets and climbs from there. */
  private startStep(): number {
    if (this.pref !== "auto") return this.clampStep(PRESET_STEP[this.pref]);
    if (this.software) return 3;
    return this.mobile ? 2 : 1;
  }

  private clampStep(i: number) {
    return Math.max(0, Math.min(QUALITY_STEPS.length - 1, i));
  }

  private applyStep(i: number, force = false) {
    if (i === this.appliedStep && !force) return;
    this.appliedStep = i;
    this.step = i;
    const st = QUALITY_STEPS[i];
    const ratio = this.targetRatio(st.pixelRatio);
    if (Math.abs(ratio - this.pixelRatio) > 0.01) this.setPixelRatio(ratio);
    this.radius = this.forcedView ?? this.cap(st.radius, 5);
    this.world.configure({ radius: this.radius, grassRadius: this.cap(st.grassRadius, 2), grassDensity: st.grassDensity, lodNear: st.lodNear });
    const far = this.radius * 32 - 10;
    const fog = this.scene.fog as THREE.Fog;
    fog.near = far * 0.38;
    fog.far = far;
    this.shadowsOn = st.shadows;
    document.documentElement.dataset.lite = st.lite ? "1" : "0";
    this.applyFx(this.fxFor(i));
  }

  /** Applies a preference change coming from the options menu. */
  private syncPreference() {
    const pref = this.game.settings.quality;
    this.applyFx(this.fx);
    if (pref === this.pref) return;
    this.pref = pref;
    this.settle = 2;
    this.goodSecs = 0;
    this.applyStep(this.startStep(), true);
  }

  /**
   * Measures the real frame rate (not the clamped simulation step) and, in Auto, walks the quality ladder:
   * down quickly when below ~50fps, up slowly after a sustained stretch near 60fps.
   */
  private trackPerformance(real: number) {
    this.fpsAcc += real;
    this.fpsFrames++;
    if (this.fpsAcc < 1) return;
    this.fps = this.fpsFrames / this.fpsAcc;
    this.fpsAcc = 0;
    this.fpsFrames = 0;
    this.game.perf = { fps: Math.round(this.fps), step: this.step, label: QUALITY_STEPS[this.step].label };
    if (this.pref !== "auto") return;
    if (this.settle > 0) {
      this.settle--;
      return;
    }
    const last = QUALITY_STEPS.length - 1;
    const now = performance.now();
    if (this.fps < 50 && this.step < last) {
      if (now - this.lastUp < 15000) this.blockUpUntil = now + 60000;
      this.goodSecs = 0;
      this.settle = 2;
      this.applyStep(this.clampStep(this.step + (this.fps < 25 ? 2 : 1)));
    } else if (this.fps >= 57 && this.step > 0) {
      this.goodSecs++;
      if (this.goodSecs >= 10 && now > this.blockUpUntil) {
        this.goodSecs = 0;
        this.settle = 2;
        this.lastUp = now;
        this.applyStep(this.step - 1);
      }
    } else {
      this.goodSecs = 0;
    }
  }

  private setPixelRatio(r: number) {
    this.pixelRatio = r;
    this.renderer.setPixelRatio(r);
    this.renderer.setSize(this.width, this.height, false);
    this.post?.setSize(this.width, this.height, r);
    this.updateReflection();
  }

  dispose() {
    this.overlay.dispose();
    this.world.dispose();
    this.sky.dispose();
    if (this.player) this.removeEnt(this.player);
    this.npcs.forEach((e) => this.removeEnt(e));
    this.monsters.forEach((e) => this.removeEnt(e));
    this.lootMeshes.forEach((o) => this.disposeObject(o));
    this.shared.forEach((s) => s.dispose());
    Object.values(this.projGeos).forEach((g) => g.dispose());
    this.projMats.forEach((m) => m.dispose());
    this.disposed = true;
    this.post?.dispose();
    this.particles?.dispose();
    this.beamAlpha.dispose();
    this.envRT?.dispose();
    this.pmrem?.dispose();
    RENDER.level = 0;
    this.renderer.dispose();
  }
}
