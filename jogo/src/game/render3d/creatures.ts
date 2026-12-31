import * as THREE from "three";
import { bakeRig, G, group, MaterialBag, METAL, mesh, type Figure, type FigurePose } from "./figure";
import { addJellyFresnel, RENDER } from "./shaders";

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ------------------------------------------------------------------ slime

/**
 * Lambert-tier slimes stay a glossy transparent Phong. With PBR they become MeshPhysical jelly: real transmission
 * (refracting the grass behind) plus iridescent clearcoat on Alto, plain transparent gloss on Médio.
 */
function jellyMaterial(color: string, glow: string) {
  if (RENDER.level === 0) {
    return new THREE.MeshPhongMaterial({ color, transparent: true, opacity: 0.8, shininess: 70, specular: new THREE.Color("#ffffff"), emissive: new THREE.Color(glow), depthWrite: false });
  }
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: new THREE.Color(glow), roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 });
  if (RENDER.level === 2) {
    m.transmission = 0.85;
    m.thickness = 0.9;
    m.ior = 1.3;
    m.attenuationColor.set(color);
    m.attenuationDistance = 1.2;
    m.iridescence = 0.35;
    m.iridescenceThicknessMinimum = 200;
    m.iridescenceThicknessMaximum = 450;
  } else {
    m.transparent = true;
    m.opacity = 0.8;
    m.depthWrite = false;
  }
  return m;
}

export function buildSlime(king: boolean): Figure {
  const bag = new MaterialBag();
  const root = group();
  const pivot = group();
  root.add(pivot);
  const base = king ? "#56d9c0" : "#6fd0ff";
  const jelly = bag.track(jellyMaterial(base, king ? "#0d3a33" : "#16405c")) as THREE.MeshPhongMaterial | THREE.MeshPhysicalMaterial;
  addJellyFresnel(jelly, king ? "#c8fff2" : "#d8f6ff");
  const jellyGlow = new THREE.Color(king ? "#0d3a33" : "#16405c");
  const core = bag.track(new THREE.MeshPhongMaterial({ color: king ? "#1f9f8a" : "#3a9bd8", transparent: true, opacity: 0.7, depthWrite: false })) as THREE.MeshPhongMaterial;
  // Transmission only refracts opaque geometry, so on Alto the nucleus must be opaque to show through the jelly.
  if (RENDER.level === 2) Object.assign(core, { transparent: false, opacity: 1, depthWrite: true });

  const bodyGeo = G.ico(0.56, 2);
  const body = mesh(bodyGeo, jelly, 0, 0.47, 0);
  body.scale.set(1, 0.86, 1);
  body.renderOrder = 1;
  pivot.add(body);
  const nucleus = mesh(G.ico(0.2, 1), core, 0.08, 0.34, -0.1);
  nucleus.renderOrder = 0;
  pivot.add(nucleus);

  const eye = bag.mat("#16202e");
  const glint = bag.glow("#ffffff");
  for (const s of [-1, 1]) {
    const e = mesh(G.sphere(0.075, 8, 6), eye, s * 0.18, 0.55, 0.46);
    e.scale.set(0.9, 1.2, 0.7);
    pivot.add(e);
    pivot.add(mesh(G.sphere(0.022, 5, 4), glint, s * 0.18 + 0.025, 0.59, 0.5));
  }
  const mouth = mesh(G.torus(0.07, 0.014, 8, Math.PI), bag.mat("#16202e"), 0, 0.38, 0.5);
  mouth.rotation.z = Math.PI;
  pivot.add(mouth);
  const bubbleMat = bag.track(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55 }));
  const bubbles: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const b = mesh(G.sphere(0.04 + i * 0.012, 6, 5), bubbleMat, -0.2 + i * 0.12, 0.2 + i * 0.12, -0.2 + i * 0.1);
    pivot.add(b);
    bubbles.push(b);
  }
  if (king) {
    const gold = bag.mat("#ffd23f", {}, METAL);
    const crown = group(0, 0.88, 0);
    crown.add(mesh(G.cyl(0.3, 0.32, 0.12, 8), gold, 0, 0, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      crown.add(mesh(G.cone(0.07, 0.24, 4), gold, Math.cos(a) * 0.28, 0.17, Math.sin(a) * 0.28));
      crown.add(mesh(G.ico(0.045, 0), bag.mat(i % 2 ? "#ff4a6a" : "#5ad0ff"), Math.cos(a) * 0.28, 0.31, Math.sin(a) * 0.28));
    }
    pivot.add(crown);
  }
  const size = king ? 3 : 1;
  root.scale.setScalar(size);
  bakeRig(root, bag, new Set<THREE.Object3D>([body, nucleus, ...bubbles]));

  return {
    root,
    height: 0.9 * size,
    update: (p: FigurePose) => {
      const breath = Math.sin(p.t * 3) * 0.025;
      const sq = p.squash;
      pivot.scale.set(1 + sq * 0.5 - breath, 1 - sq * 0.6 + breath, 1 + sq * 0.5 - breath);
      bubbles.forEach((b, i) => (b.position.y = 0.25 + ((p.t * 0.25 + i * 0.3) % 0.6)));
      const k = clamp01(p.dead);
      jelly.opacity = 0.8 * (1 - k * 0.8);
      if (k > 0) pivot.scale.set(1 + k * 0.6, 1 - k * 0.8, 1 + k * 0.6);
      jelly.emissive.copy(jellyGlow).addScalar(p.flash * 0.75);
      root.scale.setScalar(size * (k > 0.75 ? 1 - (k - 0.75) * 4 : 1));
    },
    dispose: () => bag.dispose(),
  };
}

// ------------------------------------------------------------------ wolf

export function buildWolf(): Figure {
  const bag = new MaterialBag();
  const root = group();
  const fur = bag.mat("#4d5068");
  const furDark = bag.mat("#31334a");
  const belly = bag.mat("#8b8ea8");
  const body = group(0, 0.78, 0);
  root.add(body);
  const torso = mesh(G.sphere(0.5, 12, 8), fur, 0, 0, 0);
  torso.scale.set(0.78, 0.74, 1.55);
  body.add(torso);
  const chest = mesh(G.sphere(0.4, 10, 8), belly, 0, -0.12, 0.4);
  chest.scale.set(0.8, 0.7, 1);
  body.add(chest);
  for (let i = 0; i < 6; i++) {
    const m = mesh(G.cone(0.1, 0.28, 4), furDark, 0, 0.36 - Math.abs(i - 2.5) * 0.03, -0.55 + i * 0.22);
    m.rotation.x = -0.25;
    body.add(m);
  }
  const head = group(0, 0.2, 0.95);
  body.add(head);
  head.add(mesh(G.sphere(0.3, 12, 9), fur, 0, 0.05, 0));
  const snout = mesh(G.cone(0.16, 0.5, 6), fur, 0, -0.04, 0.38);
  snout.rotation.x = Math.PI / 2;
  head.add(snout);
  head.add(mesh(G.sphere(0.055, 6, 5), bag.mat("#15151c"), 0, -0.02, 0.64));
  const eyeMat = bag.glow("#ff4a4a");
  for (const s of [-1, 1]) {
    head.add(mesh(G.sphere(0.05, 6, 5), eyeMat, s * 0.12, 0.12, 0.24));
    const ear = mesh(G.cone(0.1, 0.3, 4), furDark, s * 0.15, 0.33, -0.05);
    ear.rotation.z = -s * 0.2;
    head.add(ear);
  }
  const jaw = mesh(G.box(0.18, 0.05, 0.4), bag.mat("#d8d8e0"), 0, -0.15, 0.33);
  head.add(jaw);
  const tail = group(0, 0.1, -0.85);
  const tailMesh = mesh(G.cone(0.14, 0.8, 5), furDark, 0, 0, -0.4);
  tailMesh.rotation.x = -Math.PI / 2 - 0.3;
  tail.add(tailMesh);
  body.add(tail);
  const legs: THREE.Group[] = [];
  for (const [x, z] of [
    [-0.22, 0.55],
    [0.22, 0.55],
    [-0.22, -0.55],
    [0.22, -0.55],
  ]) {
    const leg = group(x, -0.1, z);
    leg.add(mesh(G.cyl(0.085, 0.06, 0.7, 6), fur, 0, -0.35, 0));
    leg.add(mesh(G.sphere(0.09, 6, 5), furDark, 0, -0.7, 0.04));
    body.add(leg);
    legs.push(leg);
  }
  bakeRig(root, bag, new Set<THREE.Object3D>([jaw]));

  return {
    root,
    height: 1.2,
    update: (p: FigurePose) => {
      const sw = Math.sin(p.walk * 1.1);
      const sp = p.speed;
      legs[0].rotation.x = sw * 0.9 * sp;
      legs[3].rotation.x = sw * 0.9 * sp;
      legs[1].rotation.x = -sw * 0.9 * sp;
      legs[2].rotation.x = -sw * 0.9 * sp;
      body.position.y = 0.78 + Math.abs(Math.cos(p.walk * 1.1)) * 0.06 * sp;
      body.rotation.x = 0;
      head.rotation.x = 0;
      jaw.rotation.x = 0;
      tail.rotation.y = Math.sin(p.t * 5) * 0.25 * (1 - sp * 0.5);
      if (p.state === "crouch") {
        body.position.y = 0.55;
        body.rotation.x = 0.18;
        head.rotation.x = 0.25;
        legs.forEach((l) => (l.rotation.x = 0.5));
      } else if (p.state === "lunge") {
        body.rotation.x = -0.25;
        legs[0].rotation.x = legs[1].rotation.x = -1.2;
        legs[2].rotation.x = legs[3].rotation.x = 1.0;
        jaw.rotation.x = 0.5;
      }
      if (p.airborne && p.state !== "lunge") legs.forEach((l, i) => (l.rotation.x = i < 2 ? -0.7 : 0.7));
      const k = clamp01(p.dead);
      if (k > 0) {
        body.rotation.z = k * 1.5;
        body.position.y = lerp(0.78, 0.4, k);
      } else body.rotation.z = 0;
      root.scale.setScalar(k > 0.8 ? 1 - (k - 0.8) * 5 : 1);
      bag.flash(p.flash);
    },
    dispose: () => bag.dispose(),
  };
}

// ------------------------------------------------------------------ golem

export function buildGolem(): Figure {
  const bag = new MaterialBag();
  const root = group();
  const stone = bag.mat("#868b96");
  const stoneDark = bag.mat("#5f646f");
  const moss = bag.mat("#5f9a48");
  const glow = bag.glow("#7fe8ff");
  const hips = group(0, 1.15, 0);
  root.add(hips);
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = group(s * 0.45, 0, 0);
    const thigh = mesh(G.dodeca(0.4), stoneDark, 0, -0.5, 0);
    thigh.scale.set(1, 1.5, 1);
    leg.add(thigh);
    leg.add(mesh(G.dodeca(0.38), stone, 0, -1.0, 0.08));
    hips.add(leg);
    legs.push(leg);
  }
  const torso = group(0, 0.1, 0);
  hips.add(torso);
  const chest = mesh(G.dodeca(0.95), stone, 0, 0.8, 0);
  chest.scale.set(1.05, 1.05, 0.85);
  torso.add(chest);
  torso.add(mesh(G.oct(0.3), glow, 0, 0.9, 0.78));
  torso.add(mesh(G.ico(0.28, 0), moss, -0.5, 1.5, 0.1));
  torso.add(mesh(G.ico(0.2, 0), moss, 0.55, 1.45, -0.1));
  const head = mesh(G.dodeca(0.42), stoneDark, 0, 1.9, 0.1);
  torso.add(head);
  for (const s of [-1, 1]) torso.add(mesh(G.box(0.14, 0.07, 0.07), glow, s * 0.17, 1.95, 0.5));
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = group(s * 1.1, 1.45, 0);
    arm.add(mesh(G.dodeca(0.45), stone, 0, 0, 0));
    arm.add(mesh(G.cyl(0.24, 0.3, 0.9, 7), stoneDark, 0, -0.55, 0));
    arm.add(mesh(G.dodeca(0.42), stone, 0, -1.2, 0));
    torso.add(arm);
    arms.push(arm);
  }
  bakeRig(root, bag, new Set<THREE.Object3D>());

  return {
    root,
    height: 2.5,
    update: (p: FigurePose) => {
      const sw = Math.sin(p.walk * 0.9);
      const sp = p.speed;
      legs[0].rotation.x = sw * 0.6 * sp;
      legs[1].rotation.x = -sw * 0.6 * sp;
      hips.position.y = 1.15 + Math.abs(sw) * 0.06 * sp + Math.sin(p.t * 1.6) * 0.015;
      torso.rotation.y = sw * 0.1 * sp;
      arms[0].rotation.set(-sw * 0.5 * sp, 0, 0.12);
      arms[1].rotation.set(sw * 0.5 * sp, 0, -0.12);
      if (p.attack >= 0) {
        let rx: number;
        if (p.attack < 0.35) rx = lerp(0, -2.7, clamp01(p.attack / 0.35));
        else if (p.attack < 0.62) rx = lerp(-2.7, -0.4, clamp01((p.attack - 0.35) / 0.15));
        else rx = lerp(-0.4, 0, clamp01((p.attack - 0.62) / 0.38));
        arms.forEach((a) => a.rotation.set(rx, 0, 0));
        torso.rotation.x = p.attack > 0.35 && p.attack < 0.7 ? 0.25 : -0.1;
      } else torso.rotation.x = 0;
      const k = clamp01(p.dead);
      if (k > 0) {
        torso.rotation.x = k * 0.9;
        hips.position.y = lerp(1.15, 0.5, k);
      }
      root.scale.setScalar(k > 0.8 ? 1 - (k - 0.8) * 5 : 1);
      bag.flash(p.flash);
    },
    dispose: () => bag.dispose(),
  };
}

// ------------------------------------------------------------------ dragon

function wingGeometry() {
  const g = new THREE.BufferGeometry();
  const v = new Float32Array([
    0, 0, 0, 3.8, 0.5, -0.6, 2.9, 0.1, -2.2,
    0, 0, 0, 2.9, 0.1, -2.2, 1.2, 0, -2.3,
    0, 0, 0, 1.2, 0, -2.3, 0, -0.1, -1.4,
  ]);
  g.setAttribute("position", new THREE.BufferAttribute(v, 3));
  return g;
}
let wingGeo: THREE.BufferGeometry | null = null;

export interface DragonLook {
  scale: number;
  body: string;
  dark: string;
  belly: string;
  membrane: string;
  eye: string;
  horn: string;
}

export const DRAGON_LOOKS: Record<string, DragonLook> = {
  dragao: { scale: 1.35, body: "#b83a2e", dark: "#7a241d", belly: "#e8bd62", membrane: "#8c2a22", eye: "#ffe14d", horn: "#e8dcc0" },
  dragaoNevado: { scale: 1.05, body: "#cfe3f2", dark: "#5d7f9e", belly: "#f4f8fc", membrane: "#7fa8cc", eye: "#ff8a2f", horn: "#3c4f66" },
  dragaoRubro: { scale: 1.0, body: "#8e3a5e", dark: "#3e1a33", belly: "#e89a5a", membrane: "#5e2244", eye: "#ffe14d", horn: "#e8dcc0" },
};

export function buildDragon(look: DragonLook = DRAGON_LOOKS.dragao): Figure {
  const bag = new MaterialBag();
  const root = group();
  const scale = look.scale;
  const red = bag.mat(look.body);
  const dark = bag.mat(look.dark);
  const belly = bag.mat(look.belly);
  const membrane = bag.mat(look.membrane, { side: THREE.DoubleSide });
  const body = group(0, 1.9, 0);
  root.add(body);
  const torso = mesh(G.sphere(0.95, 12, 9), red, 0, 0, 0);
  torso.scale.set(0.95, 0.85, 1.9);
  body.add(torso);
  const bellyM = mesh(G.sphere(0.8, 10, 8), belly, 0, -0.35, 0.2);
  bellyM.scale.set(0.8, 0.6, 1.6);
  body.add(bellyM);
  for (let i = 0; i < 7; i++) {
    const s = mesh(G.cone(0.15, 0.4, 4), dark, 0, 0.82 - Math.abs(i - 3) * 0.05, -1 + i * 0.35);
    s.rotation.x = -0.2;
    body.add(s);
  }
  const neck = group(0, 0.3, 1.5);
  body.add(neck);
  const neckMesh = mesh(G.cyl(0.32, 0.5, 1.4, 8), red, 0, 0.5, 0.2);
  neckMesh.rotation.x = 0.55;
  neck.add(neckMesh);
  const head = group(0, 1.2, 0.7);
  neck.add(head);
  head.add(mesh(G.sphere(0.5, 12, 9), red, 0, 0, 0));
  const snout = mesh(G.box(0.55, 0.38, 0.9), red, 0, -0.1, 0.65);
  head.add(snout);
  const jaw = mesh(G.box(0.5, 0.12, 0.8), dark, 0, -0.35, 0.6);
  head.add(jaw);
  for (const s of [-1, 1]) {
    head.add(mesh(G.sphere(0.09, 6, 5), bag.glow(look.eye), s * 0.28, 0.15, 0.35));
    const horn = mesh(G.cone(0.1, 0.7, 5), bag.mat(look.horn), s * 0.28, 0.5, -0.25);
    horn.rotation.x = -0.9;
    horn.rotation.z = -s * 0.25;
    head.add(horn);
    head.add(mesh(G.sphere(0.04, 5, 4), dark, s * 0.14, 0.0, 1.05));
  }
  const tail: THREE.Group[] = [];
  let parent: THREE.Group = body;
  let r = 0.6;
  let z = -1.7;
  for (let i = 0; i < 5; i++) {
    const seg = group(0, i === 0 ? 0 : 0, i === 0 ? z : -0.8 * (1 - i * 0.05));
    seg.add(mesh(G.cone(r, 1.0, 6), i % 2 ? red : dark, 0, 0, -0.45).rotateX(-Math.PI / 2));
    parent.add(seg);
    parent = seg;
    tail.push(seg);
    r *= 0.72;
    z = 0;
  }
  const wings: THREE.Group[] = [];
  wingGeo ??= wingGeometry();
  for (const s of [-1, 1]) {
    const wing = group(s * 0.8, 0.7, 0.3);
    const m = mesh(wingGeo, membrane);
    m.scale.x = s;
    wing.add(m);
    const bone = mesh(G.cyl(0.07, 0.05, 3.9, 5), dark, s * 1.9, 0.25, -0.3);
    bone.rotation.z = Math.PI / 2 - s * 0.12;
    wing.add(bone);
    body.add(wing);
    wings.push(wing);
  }
  const legs: THREE.Group[] = [];
  for (const [x, zz] of [
    [-0.6, 0.8],
    [0.6, 0.8],
    [-0.6, -0.7],
    [0.6, -0.7],
  ]) {
    const leg = group(x, -0.5, zz);
    leg.add(mesh(G.cyl(0.18, 0.13, 0.8, 6), dark, 0, -0.4, 0));
    leg.add(mesh(G.cone(0.22, 0.3, 4), bag.mat("#e8dcc0"), 0, -0.85, 0.12).rotateX(Math.PI / 2));
    body.add(leg);
    legs.push(leg);
  }
  root.scale.setScalar(scale);
  bakeRig(root, bag, new Set<THREE.Object3D>([jaw]));

  return {
    root,
    height: 4.2 * scale,
    update: (p: FigurePose) => {
      const flap = Math.sin(p.t * 6.5) * 0.65;
      wings[0].rotation.z = -flap - 0.15;
      wings[1].rotation.z = flap + 0.15;
      tail.forEach((s, i) => (s.rotation.y = Math.sin(p.t * 2.2 - i * 0.6) * 0.22));
      body.position.y = 1.9 + Math.sin(p.t * 3.2) * 0.1;
      body.rotation.x = p.state === "dive" ? 0.55 : 0.05 + Math.sin(p.t * 3.2) * 0.03;
      legs.forEach((l, i) => (l.rotation.x = 0.5 + Math.sin(p.t * 3 + i) * 0.1));
      const breathing = p.state === "breath";
      jaw.rotation.x = breathing ? 0.6 : p.attack >= 0 || p.state === "windup" ? 0.4 : 0;
      neck.rotation.x = breathing ? 0.25 : -0.15;
      if (p.state === "land") {
        wings[0].rotation.z = -0.9 + flap * 0.15;
        wings[1].rotation.z = 0.9 - flap * 0.15;
        body.rotation.x = -0.1;
        body.position.y = 0.7;
        legs.forEach((l) => (l.rotation.x = 0));
      }
      const k = clamp01(p.dead);
      if (k > 0) {
        body.rotation.z = k * 1.2;
        body.position.y = lerp(1.9, 0.6, k);
      } else body.rotation.z = 0;
      root.scale.setScalar(scale * (k > 0.8 ? 1 - (k - 0.8) * 5 : 1));
      bag.flash(p.flash);
    },
    dispose: () => bag.dispose(),
  };
}
