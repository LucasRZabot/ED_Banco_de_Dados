import * as THREE from "three";
import { clamp, damp } from "../core/math";
import { SPD } from "../entities/monsterAI";
import type { LootDrop, Monster, Npc, Projectile } from "../entities/types";
import { Player } from "../entities/player";
import type { Game } from "../Game";
import { RARITY_INFO } from "../loot/items";
import { MONSTER_LOOKS } from "../render/monsters";
import { heightAt } from "../world/terrain";
import { buildDragon, buildGolem, buildSlime, buildWolf } from "./creatures";
import { IDLE_POSE, type Figure, type FigurePose } from "./figure";
import { buildHumanoid } from "./humanoid";
import { Overlay } from "./overlay";
import { Sky } from "./sky";
import { PRESET_STEP, QUALITY_STEPS, type QualityPref } from "../settings";
import { World3D, type ViewInfo } from "./World3D";

interface Ent {
  fig: Figure;
  shadow: THREE.Mesh;
  phase: number;
  key: string;
}

const FOG = "#c9e8f7";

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

export function detectMobile(): boolean {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search);
  if (q.get("mobile") === "1") return true;
  if (q.get("mobile") === "0") return false;
  return window.matchMedia?.("(pointer: coarse)").matches || (navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 900);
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
      antialias: !this.mobile && !this.software && (this.pref === "auto" || this.pref === "alto"),
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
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
    this.scene.fog = new THREE.Fog(FOG, far * 0.38, far);
    this.camera.far = 1800;
    this.scene.add(this.sky.group, this.hemi, this.sun, this.sun.target);
    this.overlay = new Overlay(overlayEl);

    const pGeo = new THREE.IcosahedronGeometry(1, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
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
        return buildDragon();
      default:
        return buildHumanoid(MONSTER_LOOKS[m.def.kind], "#ff8a5a");
    }
  }

  private addEnt(fig: Figure, shadowSize: number, key: string): Ent {
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.scale.setScalar(shadowSize);
    shadow.renderOrder = 1;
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
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 10), new THREE.MeshLambertMaterial({ color: "#ffd23f", emissive: "#6a4a00", flatShading: true }));
      m.rotation.x = Math.PI / 2;
      o.add(m);
    } else if (l.kind === "potion") {
      const red = new THREE.MeshLambertMaterial({ color: "#ff4d79", emissive: "#5a0f24", flatShading: true });
      const glass = new THREE.MeshLambertMaterial({ color: "#f2f6ff", flatShading: true });
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), red);
      b.position.y = -0.05;
      const n = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.18, 6), glass);
      n.position.y = 0.2;
      o.add(b, n);
    } else if (l.item) {
      const color = RARITY_INFO[l.item.rarity].color;
      if (l.chest) {
        const wood = new THREE.MeshLambertMaterial({ color: "#8a5a34", flatShading: true });
        const gold = new THREE.MeshLambertMaterial({ color: "#ffd23f", emissive: color, flatShading: true });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6), wood);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 8, 1, false, 0, Math.PI), wood);
        lid.rotation.z = Math.PI / 2;
        lid.rotation.y = Math.PI / 2;
        lid.position.y = 0.25;
        const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.05), gold);
        clasp.position.set(0, 0.2, 0.31);
        o.add(body, lid, clasp);
        o.scale.setScalar(1.3);
      } else {
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.55, flatShading: true }));
        gem.scale.set(1, 1.35, 1);
        o.add(gem);
      }
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.3, 4, 8, 1, true),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      beam.position.y = 2;
      beam.name = "beam";
      o.add(beam);
    }
    this.scene.add(o);
    return o;
  }

  private disposeObject(o: THREE.Object3D) {
    this.scene.remove(o);
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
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
      mat = new THREE.MeshBasicMaterial({ color: pr.color });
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

    // Pull the camera in when terrain would block the view.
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
    const desired = this.v.set(tx + dx * k, ty + dy * k, tz + dz * k);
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

  // ------------------------------------------------------------------ frame

  frame(dt: number) {
    this.t += dt;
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

    this.sky.update(this.camera.position, this.t);
    this.sun.position.set(p.x + 60, 95, p.z + 38);
    this.sun.target.position.set(p.x, p.y, p.z);

    this.overlay.update(g, this.camera, this.width, this.height, this.t);
    this.renderer.render(this.scene, this.camera);
    const now = performance.now();
    this.frameMs = Math.min(1000, now - this.lastReal);
    this.trackPerformance(this.frameMs / 1000);
    this.lastReal = now;
    this.syncPreference();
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
  }

  /** Applies a preference change coming from the options menu. */
  private syncPreference() {
    const pref = this.game.settings.quality;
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
    this.renderer.dispose();
  }
}
