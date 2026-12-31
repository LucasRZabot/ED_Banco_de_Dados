import * as THREE from "three";
import type { Appearance } from "../classes/types";
import { hostSkinnedFigure } from "./characterModels";
import { bakeRig, buildWeapon, G, group, MaterialBag, mesh, type Figure, type FigurePose } from "./figure";

const HIP_Y = 0.82;
const SHOULDER_Y = 0.5;
const HEAD_Y = 0.8;

const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/**
 * Low-poly humanoid built from Appearance data: round head, simple eyes, hood/hat/helmet,
 * per-class armour pieces and a weapon. Pivots sit at joints so animation is plain rotation.
 */
export function buildHumanoid(look: Appearance, accent = "#9fd8ff"): Figure {
  return hostSkinnedFigure(buildProceduralHumanoid(look, accent), look, accent);
}

/** Low-poly fallback used until a CC0 skin loads, and whenever that file is missing. */
function buildProceduralHumanoid(look: Appearance, accent = "#9fd8ff"): Figure {
  const bag = new MaterialBag();
  const root = group();
  const body = group();
  const tilt = group(0, 0.9, 0);
  tilt.add(body);
  body.position.y = -0.9;
  root.add(tilt);

  const skin = bag.mat(look.skin);
  const tunic = bag.mat(look.tunic);
  const sleeveColor = look.sleeves ?? look.tunic;
  const sleeve = bag.mat(sleeveColor);
  const pants = bag.mat(look.pants);
  const boots = bag.mat(look.boots);
  const skeleton = !!look.skeleton;

  // ---- legs
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = group(s * 0.13, HIP_Y, 0);
    if (skeleton) {
      leg.add(mesh(G.cyl(0.04, 0.035, 0.78, 5), skin, 0, -0.4, 0));
      leg.add(mesh(G.ico(0.07, 0), skin, 0, -0.78, 0.02));
    } else if (look.robe) {
      leg.add(mesh(G.cyl(0.1, 0.09, 0.62, 7), pants, 0, -0.31, 0));
      leg.add(mesh(G.cyl(0.115, 0.12, 0.2, 7), boots, 0, -0.72, 0.01));
      const toe = mesh(G.sphere(0.115, 8, 6), boots, 0, -0.78, 0.06);
      toe.scale.set(1, 0.7, 1.35);
      leg.add(toe);
    } else {
      leg.add(mesh(G.cyl(0.105, 0.09, 0.62, 7), pants, 0, -0.31, 0));
      leg.add(mesh(G.cyl(0.115, 0.125, 0.22, 7), boots, 0, -0.71, 0.0));
      const toe = mesh(G.sphere(0.12, 8, 6), boots, 0, -0.76, 0.06);
      toe.scale.set(0.95, 0.65, 1.4);
      leg.add(toe);
    }
    body.add(leg);
    legs.push(leg);
  }

  // ---- torso
  const torso = group(0, HIP_Y, 0);
  body.add(torso);
  if (skeleton) {
    torso.add(mesh(G.cyl(0.035, 0.035, 0.62, 5), skin, 0, 0.3, -0.02));
    for (let i = 0; i < 4; i++) {
      const rib = mesh(G.torus(0.2 - i * 0.012, 0.022, 9), skin, 0, 0.14 + i * 0.12, 0);
      rib.rotation.x = Math.PI / 2;
      rib.scale.set(1, 0.7, 1);
      torso.add(rib);
    }
    torso.add(mesh(G.cyl(0.22, 0.14, 0.12, 6), skin, 0, 0.0, 0));
  } else {
    torso.add(mesh(G.cyl(0.26, 0.21, 0.62, 10), tunic, 0, 0.31, 0));
    if (look.robe) torso.add(mesh(G.cyl(0.215, 0.42, 0.95, 10), tunic, 0, -0.18, 0));
    if (look.armor) {
      torso.add(mesh(G.cyl(0.285, 0.235, 0.44, 10), bag.mat(look.armor), 0, 0.4, 0));
      for (const s of [-1, 1]) torso.add(mesh(G.ico(0.16, 1), bag.mat(look.armor), s * 0.3, 0.57, 0));
    }
    if (look.belt) torso.add(mesh(G.cyl(0.235, 0.235, 0.07, 10), bag.mat(look.belt), 0, 0.04, 0));
    if (look.belt) torso.add(mesh(G.box(0.1, 0.09, 0.04), bag.mat("#e0c25a"), 0, 0.04, 0.235));
  }

  // ---- head
  const head = group(0, HEAD_Y, 0);
  torso.add(head);
  const headMesh = mesh(G.sphere(0.27, 14, 10), skin, 0, 0.26, 0);
  head.add(headMesh);
  const eyeMat = look.glowEyes ? bag.glow(look.glowEyes) : bag.mat("#1b1b24");
  const eyes: THREE.Mesh[] = [];
  const brows: THREE.Mesh[] = [];
  const browMat = bag.mat(look.hair ?? "#2a2018");
  for (const s of [-1, 1]) {
    const e = mesh(G.sphere(0.047, 8, 6), eyeMat, s * 0.095, 0.3, 0.235);
    head.add(e);
    eyes.push(e);
    if (!look.glowEyes && !skeleton) head.add(mesh(G.sphere(0.014, 5, 4), bag.glow("#ffffff"), s * 0.095 + 0.016, 0.32, 0.275));
    const b = mesh(G.box(0.1, 0.02, 0.03), browMat, s * 0.095, 0.375, 0.24);
    head.add(b);
    brows.push(b);
  }
  const mouth = mesh(G.box(0.1, 0.022, 0.02), bag.mat("#4a2020"), 0, 0.17, 0.255);
  head.add(mouth);
  if (skeleton) {
    head.add(mesh(G.box(0.15, 0.08, 0.12), skin, 0, 0.1, 0.12));
    mouth.visible = false;
    brows.forEach((b) => (b.visible = false));
  }
  if (look.hair && !look.hood && !look.hat && !look.helmet) {
    const hair = mesh(G.cap(0.285, Math.PI * 0.56), bag.mat(look.hair), 0, 0.27, -0.015);
    hair.rotation.x = -0.28;
    head.add(hair);
    head.add(mesh(G.ico(0.1, 0), bag.mat(look.hair), 0, 0.55, -0.1));
  }
  if (look.hood) {
    const hm = bag.mat(look.hood, { side: THREE.DoubleSide });
    const hood = mesh(G.hood(0.32), hm, 0, 0.27, -0.02);
    head.add(hood);
    const tip = mesh(G.cone(0.14, 0.32, 6), hm, 0, 0.5, -0.22);
    tip.rotation.x = -0.9;
    head.add(tip);
  }
  if (look.hat) {
    const hat = bag.mat(look.hat.color);
    head.add(mesh(G.cyl(0.42, 0.42, 0.035, 14), hat, 0, 0.42, 0));
    head.add(mesh(G.cyl(0.2, 0.22, 0.05, 12), bag.mat(look.hat.band), 0, 0.46, 0));
    const tip = mesh(G.cone(0.23, 0.62, 10), hat, 0, 0.78, 0);
    tip.rotation.x = -0.18;
    head.add(tip);
  }
  if (look.helmet) {
    const hm = bag.mat(look.helmet);
    head.add(mesh(G.cap(0.3, Math.PI * 0.68), hm, 0, 0.27, 0));
    head.add(mesh(G.box(0.04, 0.16, 0.34), hm, 0, 0.58, -0.02));
    head.add(mesh(G.box(0.2, 0.03, 0.02), bag.glow(look.glowEyes ?? "#ffffff"), 0, 0.3, 0.29));
  }
  if (look.mask) head.add(mesh(G.box(0.3, 0.13, 0.1), bag.mat(look.mask), 0, 0.14, 0.2));
  if (look.ears === "goblin") {
    for (const s of [-1, 1]) {
      const ear = mesh(G.cone(0.07, 0.3, 4), skin, s * 0.3, 0.3, 0);
      ear.rotation.z = -s * 1.2;
      head.add(ear);
    }
  }

  // ---- arms
  const arms: THREE.Group[] = [];
  const hands: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = group(s * 0.33, SHOULDER_Y, 0);
    if (skeleton) arm.add(mesh(G.cyl(0.032, 0.03, 0.6, 5), skin, 0, -0.3, 0));
    else {
      arm.add(mesh(G.cyl(0.08, 0.07, 0.6, 7), sleeve, 0, -0.3, 0));
      arm.add(mesh(G.ico(0.095, 0), look.armor ? bag.mat(look.armor) : sleeve, 0, 0.0, 0));
    }
    arm.add(mesh(G.sphere(0.085, 8, 6), skin, 0, -0.63, 0));
    const hand = group(0, -0.63, 0);
    arm.add(hand);
    torso.add(arm);
    arms.push(arm);
    hands.push(hand);
  }
  const [armL, armR] = arms;

  if (look.cape) {
    const cape = group(0, 0.6, -0.24);
    cape.add(mesh(G.box(0.56, 1.0, 0.04), bag.mat(look.cape, { side: THREE.DoubleSide }), 0, -0.5, 0));
    torso.add(cape);
    cape.name = "cape";
  }
  if (look.shield) {
    const sh = group(0, -0.3, 0.12);
    const disc = mesh(G.cyl(0.3, 0.3, 0.06, 10), bag.mat(look.shield.color), 0, 0, 0);
    disc.rotation.z = Math.PI / 2;
    sh.add(disc);
    const rim = mesh(G.torus(0.3, 0.03, 10), bag.mat(look.shield.rim), 0, 0, 0);
    rim.rotation.y = Math.PI / 2;
    sh.add(rim);
    sh.position.x = -0.12;
    armL.add(sh);
  }

  // ---- weapon
  const weaponHold = look.weapon;
  if (weaponHold !== "fists") {
    const wpn = buildWeapon(weaponHold, look.weaponColor, accent, bag, false, look.weaponModel);
    if (wpn) {
      if (weaponHold === "bow") {
        wpn.rotation.x = 1.3;
        hands[0].add(wpn);
      } else {
        wpn.rotation.x = -0.75;
        hands[1].add(wpn);
      }
    }
    if (weaponHold === "daggers") {
      const w2 = buildWeapon("daggers", look.weaponColor, accent, bag, true);
      if (w2) {
        w2.rotation.x = -0.75;
        hands[0].add(w2);
      }
    }
  }
  const cape = torso.getObjectByName("cape") as THREE.Group | undefined;
  const bowMode = weaponHold === "bow";
  const staffMode = weaponHold === "staff";

  bakeRig(root, bag, new Set<THREE.Object3D>([...eyes, ...brows, mouth]));

  const scale = look.scale ?? 1;
  root.scale.setScalar(scale);

  const restArmX = bowMode ? [-1.35, -0.4] : staffMode ? [-0.1, -0.5] : [-0.1, -0.3];

  const update = (p: FigurePose) => {
    const sp = p.speed;
    const w = p.walk;
    const sw = Math.sin(w);
    const idle = Math.sin(p.t * 2.1) * 0.018;
    body.visible = true;

    // Legs and stride
    if (p.airborne) {
      legs[0].rotation.x = -0.5;
      legs[1].rotation.x = 0.35;
    } else {
      legs[0].rotation.x = sw * 0.85 * sp;
      legs[1].rotation.x = -sw * 0.85 * sp;
    }
    torso.position.y = HIP_Y + Math.abs(Math.cos(w)) * 0.045 * sp + idle * 0.6;
    torso.rotation.x = 0.1 * sp;
    torso.rotation.y = 0;
    head.rotation.set(0, 0, 0);
    armL.rotation.set(restArmX[0] - sw * 0.7 * sp, 0, 0.1);
    armR.rotation.set(restArmX[1] + sw * 0.7 * sp, 0, -0.1);
    if (p.airborne) {
      armL.rotation.set(-0.5, 0, 0.7);
      armR.rotation.set(-0.5, 0, -0.7);
    }
    if (bowMode) armL.rotation.x = Math.min(armL.rotation.x, -1.3);

    // Attacks
    if (p.attack >= 0) {
      const a = p.attack;
      if (!p.ranged) {
        let rx: number;
        let tw: number;
        if (a < 0.35) {
          const k = easeOut(a / 0.35);
          rx = lerp(-0.3, -2.7, k);
          tw = lerp(0, 0.5, k);
        } else if (a < 0.62) {
          const k = easeOut((a - 0.35) / 0.27);
          rx = lerp(-2.7, -1.0, k);
          tw = lerp(0.5, -0.55, k);
        } else {
          const k = clamp01((a - 0.62) / 0.38);
          rx = lerp(-1.0, -0.3, k);
          tw = lerp(-0.55, 0, k);
        }
        armR.rotation.set(rx, 0, -0.1);
        torso.rotation.y = tw;
        if (weaponHold === "daggers") armL.rotation.set(rx * 0.9, 0, 0.1);
        torso.rotation.x = 0.15 + (a > 0.35 && a < 0.7 ? 0.2 : 0);
      } else if (bowMode) {
        const k = a < 0.5 ? easeOut(a / 0.5) : 1 - clamp01((a - 0.5) / 0.4) * 0.2;
        armL.rotation.set(-1.5, 0.15, 0.05);
        armR.rotation.set(-1.4 - k * 0.1, 0.9 * k, 0.1);
        torso.rotation.y = -0.35 * k;
      } else {
        const k = a < 0.5 ? easeOut(a / 0.5) : 1 - (a - 0.5) * 1.2;
        armR.rotation.set(-1.0 - 0.9 * k, 0, -0.1);
        armL.rotation.set(-0.8 - 0.5 * k, 0, 0.2);
        torso.rotation.x = -0.12 * k;
      }
    }

    // Expression
    const e = p.expression;
    const eyeY = e === "surprised" ? 1.35 : e === "happy" ? 0.35 : e === "hurt" ? 0.45 : e === "angry" ? 0.75 : 1;
    const eyeX = e === "surprised" ? 1.25 : 1;
    eyes.forEach((m) => m.scale.set(eyeX, eyeY, 1));
    brows.forEach((b, i) => {
      const s = i === 0 ? -1 : 1;
      b.rotation.z = e === "angry" ? -s * 0.45 : e === "surprised" ? s * 0.08 : e === "hurt" ? s * 0.4 : 0;
      b.position.y = e === "surprised" ? 0.4 : 0.375;
    });
    mouth.scale.set(e === "surprised" ? 0.5 : e === "happy" ? 1.3 : 1, e === "surprised" ? 5 : e === "happy" ? 1.8 : 1, 1);

    if (cape) cape.rotation.x = 0.12 + sp * 0.6 + (p.airborne ? 0.4 : 0) + Math.sin(p.t * 3 + w) * 0.05;

    // Roll: forward flip with tucked limbs
    tilt.rotation.x = 0;
    tilt.position.y = 0.9;
    if (p.roll >= 0) {
      tilt.rotation.x = p.roll * Math.PI * 2;
      tilt.position.y = 0.9 - 0.25;
      legs[0].rotation.x = legs[1].rotation.x = -1.3;
      armL.rotation.set(-1.2, 0, 0.3);
      armR.rotation.set(-1.2, 0, -0.3);
    }

    // Death: topple backwards
    if (p.dead > 0) {
      const k = easeOut(clamp01(p.dead));
      tilt.rotation.x = -k * (Math.PI / 2 - 0.1);
      tilt.position.y = lerp(0.9, 0.22, k);
      armL.rotation.set(-2.4 * k, 0, 0.6);
      armR.rotation.set(-2.2 * k, 0, -0.6);
      legs[0].rotation.x = 0.3 * k;
      legs[1].rotation.x = -0.2 * k;
      eyes.forEach((m) => m.scale.set(1, 0.15, 1));
    }
    root.scale.setScalar(scale * (p.dead > 0.8 ? 1 - (p.dead - 0.8) * 4 : 1));
    bag.flash(p.flash);
  };

  return {
    root,
    height: 1.9 * scale,
    update,
    dispose: () => bag.dispose(),
  };
}
