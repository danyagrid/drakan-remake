import * as THREE from 'three';

export interface GeraltBunnyOptions {
  /** Uniform visual scale (default 1.0, ~0.42 m body height, ~0.62 m to ear tips). */
  scale?: number;
  /** Optional initial local position [x, y, z]. */
  position?: readonly [number, number, number];
  /** Optional initial Y yaw in radians. */
  rotationY?: number;
  /** Cast shadows (default true). */
  castShadow?: boolean;
  /** Receive shadows (default true). */
  receiveShadow?: boolean;
}

export interface GeraltBunnyController {
  readonly root: THREE.Group;
  readonly petCount: number;
  readonly isHappy: boolean;
  /** Advance idle breathing, ear twitches, and happy-hop animation (zero allocations). */
  update(dt: number): void;
  /** Trigger Geralt's delighted double-hop, ear wiggle, spin, and sparkle reaction. */
  pet(): void;
  /** Alias for pet() so callers can bind either controller.pet or controller.onPet. */
  onPet(): void;
  /** Remove from parent and dispose every owned geometry and material. */
  dispose(): void;
}

interface JoySparkle {
  mesh: THREE.Mesh;
  angle: number;
  phaseOffset: number;
  orbitRadius: number;
}

const PET_DURATION = 1.15;
const TWO_PI = Math.PI * 2;
const LEFT_EAR_BASE_Z = 0.24;
const RIGHT_EAR_BASE_Z = -0.24;
const HEAD_BASE_Y = 0.285;
const BODY_BASE_Y = 0.0;

/**
 * Self-contained, zero-external-asset procedural Three.js Easter egg:
 * Geralt the White Bunny — plump white fur, big fluffy cheeks, signature vertical
 * white head crest/tuft, stern dark eyes, and two miniature crossed swords
 * (silver + steel) strapped across his back.
 */
export function createGeraltBunny(options: GeraltBunnyOptions = {}): GeraltBunnyController {
  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  };

  // Materials (soft matte fur, glossy stern eyes, metallic silver & steel blades).
  const furWhite = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.9, metalness: 0.02 }),
  );
  const furCream = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe6e8ee, roughness: 0.94, metalness: 0.0 }),
  );
  const innerEarMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe9b7be, roughness: 0.86, metalness: 0.0 }),
  );
  const noseMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd98f9a, roughness: 0.65, metalness: 0.02 }),
  );
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.14, metalness: 0.2 }),
  );
  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4a2f1d, roughness: 0.82, metalness: 0.06 }),
  );
  const scabbardMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2f1d14, roughness: 0.78, metalness: 0.08 }),
  );
  const silverMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdce6f2, roughness: 0.2, metalness: 0.86 }),
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8c96a4, roughness: 0.3, metalness: 0.78 }),
  );
  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd9b14c, roughness: 0.3, metalness: 0.82 }),
  );
  const gripMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1d1a1c, roughness: 0.88, metalness: 0.05 }),
  );
  const sparkleGold = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffe07d }),
  );
  const sparkleRose = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffb3c8 }),
  );

  // Root & animation pivots (feet grounded at y = 0, facing -Z).
  const root = new THREE.Group();
  root.name = 'geralt_the_white_bunny';
  const scale = options.scale ?? 1;
  root.scale.setScalar(scale);
  if (options.position) {
    root.position.set(options.position[0], options.position[1], options.position[2]);
  }
  if (options.rotationY !== undefined) {
    root.rotation.y = options.rotationY;
  }

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'geralt_body_pivot';
  root.add(bodyPivot);

  // Plump torso, rounded haunches, chest fluff puff.
  const torsoGeo = trackGeo(new THREE.IcosahedronGeometry(0.145, 1));
  const torso = makeMesh(torsoGeo, furWhite, 0, 0.145, 0.01);
  torso.scale.set(0.96, 1.02, 1.12);
  bodyPivot.add(torso);

  const haunchGeo = trackGeo(new THREE.DodecahedronGeometry(0.115, 0));
  const haunch = makeMesh(haunchGeo, furWhite, 0, 0.11, 0.085);
  haunch.scale.set(1.12, 0.86, 0.94);
  bodyPivot.add(haunch);

  const chestPuffGeo = trackGeo(new THREE.IcosahedronGeometry(0.095, 0));
  const chestPuff = makeMesh(chestPuffGeo, furCream, 0, 0.175, -0.095);
  chestPuff.scale.set(0.98, 0.88, 0.72);
  bodyPivot.add(chestPuff);

  // Four tucked paws.
  const frontPawGeo = trackGeo(new THREE.BoxGeometry(0.056, 0.04, 0.085));
  const hindPawGeo = trackGeo(new THREE.BoxGeometry(0.072, 0.044, 0.125));
  bodyPivot.add(
    makeMesh(frontPawGeo, furCream, -0.068, 0.02, -0.095),
    makeMesh(frontPawGeo, furCream, 0.068, 0.02, -0.095),
    makeMesh(hindPawGeo, furWhite, -0.092, 0.022, 0.06),
    makeMesh(hindPawGeo, furWhite, 0.092, 0.022, 0.06),
  );

  // Fluffy cotton tail.
  const tailPivot = new THREE.Group();
  tailPivot.name = 'geralt_tail_pivot';
  tailPivot.position.set(0, 0.11, 0.185);
  const tailGeo = trackGeo(new THREE.IcosahedronGeometry(0.058, 0));
  tailPivot.add(makeMesh(tailGeo, furWhite, 0, 0, 0.025));
  bodyPivot.add(tailPivot);

  // Leather cross-harness + tiny wolf/cat-style gold medallion on chest.
  const strapGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.27, 0.014));
  const frontStrapA = makeMesh(strapGeo, leatherMat, 0, 0.185, -0.145);
  frontStrapA.rotation.z = 0.62;
  const frontStrapB = makeMesh(strapGeo, leatherMat, 0, 0.185, -0.145);
  frontStrapB.rotation.z = -0.62;
  const beltGeo = trackGeo(new THREE.TorusGeometry(0.132, 0.012, 6, 12));
  const chestBelt = makeMesh(beltGeo, leatherMat, 0, 0.165, 0.01);
  chestBelt.rotation.x = Math.PI / 2 - 0.18;
  const medallionGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.01, 6));
  const medallion = makeMesh(medallionGeo, goldMat, 0, 0.175, -0.162);
  medallion.rotation.x = Math.PI / 2;
  bodyPivot.add(frontStrapA, frontStrapB, chestBelt, medallion);

  // Dual crossed witcher swords on back (silver + steel).
  const swordsGroup = new THREE.Group();
  swordsGroup.name = 'geralt_crossed_swords';
  swordsGroup.position.set(0, 0.215, 0.145);
  swordsGroup.rotation.x = 0.22;
  bodyPivot.add(swordsGroup);

  const scabbardGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.29, 0.014));
  const bladeTipGeo = trackGeo(new THREE.ConeGeometry(0.012, 0.065, 4));
  const guardGeo = trackGeo(new THREE.BoxGeometry(0.078, 0.012, 0.018));
  const gripGeo = trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.072, 6));
  const pommelGeo = trackGeo(new THREE.OctahedronGeometry(0.013, 0));

  const buildSword = (
    metalMat: THREE.Material,
    angleZ: number,
    zOffset: number,
    angledGuard: boolean,
  ): THREE.Group => {
    const sword = new THREE.Group();
    sword.rotation.z = angleZ;
    sword.position.z = zOffset;

    sword.add(makeMesh(scabbardGeo, scabbardMat, 0, -0.02, 0));

    // Exposed gleaming blade shoulder & lower tip below scabbard.
    const lowerTip = makeMesh(bladeTipGeo, metalMat, 0, -0.195, 0);
    lowerTip.rotation.z = Math.PI;
    sword.add(lowerTip);

    // Crossguard (V-shaped on silver sword, straight on steel sword).
    if (angledGuard) {
      const leftHalf = makeMesh(guardGeo, metalMat, -0.02, 0.132, 0);
      leftHalf.scale.set(0.55, 1, 1);
      leftHalf.rotation.z = -0.32;
      const rightHalf = makeMesh(guardGeo, metalMat, 0.02, 0.132, 0);
      rightHalf.scale.set(0.55, 1, 1);
      rightHalf.rotation.z = 0.32;
      sword.add(leftHalf, rightHalf);
    } else {
      sword.add(makeMesh(guardGeo, metalMat, 0, 0.13, 0));
    }

    sword.add(
      makeMesh(gripGeo, gripMat, 0, 0.17, 0),
      makeMesh(pommelGeo, metalMat, 0, 0.212, 0),
    );
    return sword;
  };

  // Silver sword (right shoulder hilt) & steel sword (left shoulder hilt).
  swordsGroup.add(
    buildSword(silverMat, -0.58, 0.016, true),
    buildSword(steelMat, 0.58, 0.0, false),
  );

  // Head pivot with big fluffy cheeks, stern eyes, brow ridges, pink nose, ears & signature vertical crest.
  const headPivot = new THREE.Group();
  headPivot.name = 'geralt_head_pivot';
  headPivot.position.set(0, HEAD_BASE_Y, -0.085);
  bodyPivot.add(headPivot);

  const craniumGeo = trackGeo(new THREE.IcosahedronGeometry(0.112, 1));
  const cranium = makeMesh(craniumGeo, furWhite, 0, 0.045, 0);
  cranium.scale.set(1.06, 0.96, 1.0);
  headPivot.add(cranium);

  // Distinct big puffy cheeks.
  const cheekGeo = trackGeo(new THREE.IcosahedronGeometry(0.068, 1));
  const leftCheek = makeMesh(cheekGeo, furWhite, -0.072, 0.008, -0.048);
  leftCheek.scale.set(1.12, 0.88, 0.94);
  const rightCheek = makeMesh(cheekGeo, furWhite, 0.072, 0.008, -0.048);
  rightCheek.scale.set(1.12, 0.88, 0.94);
  headPivot.add(leftCheek, rightCheek);

  // Tiny pink nose.
  const noseGeo = trackGeo(new THREE.OctahedronGeometry(0.017, 0));
  const nose = makeMesh(noseGeo, noseMat, 0, 0.028, -0.118);
  nose.scale.set(1.2, 0.82, 0.85);
  headPivot.add(nose);

  // Stern little dark eyes with angled brow ridges.
  const eyeGeo = trackGeo(new THREE.IcosahedronGeometry(0.019, 1));
  const browGeo = trackGeo(new THREE.BoxGeometry(0.046, 0.013, 0.024));
  const leftEye = makeMesh(eyeGeo, eyeMat, -0.046, 0.056, -0.098);
  const rightEye = makeMesh(eyeGeo, eyeMat, 0.046, 0.056, -0.098);
  const leftBrow = makeMesh(browGeo, furCream, -0.048, 0.076, -0.098);
  leftBrow.rotation.z = -0.34;
  leftBrow.rotation.y = 0.22;
  const rightBrow = makeMesh(browGeo, furCream, 0.048, 0.076, -0.098);
  rightBrow.rotation.z = 0.34;
  rightBrow.rotation.y = -0.22;
  headPivot.add(leftEye, rightEye, leftBrow, rightBrow);

  // Signature vertical white crest / tuft on top of his head (3 overlapping upright spikes).
  const crestGroup = new THREE.Group();
  crestGroup.name = 'geralt_head_crest';
  crestGroup.position.set(0, 0.145, -0.018);
  const mainTuftGeo = trackGeo(new THREE.ConeGeometry(0.032, 0.125, 5));
  const sideTuftGeo = trackGeo(new THREE.ConeGeometry(0.024, 0.092, 5));
  const centerTuft = makeMesh(mainTuftGeo, furWhite, 0, 0.058, 0);
  centerTuft.rotation.x = -0.12;
  const foreTuft = makeMesh(sideTuftGeo, furWhite, 0, 0.042, -0.026);
  foreTuft.rotation.x = -0.34;
  const backTuft = makeMesh(sideTuftGeo, furCream, 0, 0.038, 0.026);
  backTuft.rotation.x = 0.18;
  crestGroup.add(centerTuft, foreTuft, backTuft);
  headPivot.add(crestGroup);

  // Tall upright ears with blush inner strips.
  const earOuterGeo = trackGeo(new THREE.ConeGeometry(0.036, 0.225, 5));
  const earInnerGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.145, 0.008));

  const buildEar = (name: string, x: number, baseRotZ: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(x, 0.122, 0.015);
    pivot.rotation.z = baseRotZ;
    pivot.rotation.x = -0.08;

    const outer = makeMesh(earOuterGeo, furWhite, 0, 0.102, 0);
    outer.scale.set(1.0, 1.0, 0.56);
    const inner = makeMesh(earInnerGeo, innerEarMat, 0, 0.09, -0.02);
    pivot.add(outer, inner);
    return pivot;
  };

  const leftEarPivot = buildEar('geralt_ear_left', -0.062, LEFT_EAR_BASE_Z);
  const rightEarPivot = buildEar('geralt_ear_right', 0.062, RIGHT_EAR_BASE_Z);
  headPivot.add(leftEarPivot, rightEarPivot);

  // Preallocated joy sparkles for pet() animation (hidden at idle, zero runtime allocations).
  const sparkleGeo = trackGeo(new THREE.OctahedronGeometry(0.022, 0));
  const sparkles: JoySparkle[] = [
    { mesh: makeMesh(sparkleGeo, sparkleGold), angle: 0, phaseOffset: 0.0, orbitRadius: 0.23 },
    { mesh: makeMesh(sparkleGeo, sparkleRose), angle: TWO_PI / 3, phaseOffset: 0.12, orbitRadius: 0.26 },
    { mesh: makeMesh(sparkleGeo, sparkleGold), angle: (TWO_PI * 2) / 3, phaseOffset: 0.24, orbitRadius: 0.21 },
  ];
  for (let i = 0; i < sparkles.length; i += 1) {
    sparkles[i].mesh.visible = false;
    sparkles[i].mesh.castShadow = false;
    sparkles[i].mesh.receiveShadow = false;
    root.add(sparkles[i].mesh);
  }

  // Mutable scalar animation state (strictly zero heap allocations during update/pet).
  let elapsed = 0;
  let petTimer = 0;
  let petCount = 0;
  let disposed = false;

  const triggerPet = (): void => {
    if (disposed) {
      return;
    }
    petCount += 1;
    petTimer = PET_DURATION;
  };

  const update = (dt: number): void => {
    if (disposed) {
      return;
    }
    const clampedDt = dt > 0 ? Math.min(0.1, dt) : 0;
    elapsed += clampedDt;

    // Idle breathing + asymmetric organic ear twitch.
    const breath = Math.sin(elapsed * 2.7);
    let bodyY = BODY_BASE_Y;
    let bodyScaleX = 1.0 + breath * 0.018;
    let bodyScaleY = 1.0 - breath * 0.02;
    let bodyScaleZ = 1.0 + breath * 0.018;
    let bodyRotY = 0;

    // Occasional sharp ear twitch pulse computed purely from scalars.
    const leftCycle = elapsed % 3.7;
    const rightCycle = (elapsed + 1.9) % 4.3;
    const leftTwitch = leftCycle < 0.24 ? Math.sin((leftCycle / 0.24) * TWO_PI) * 0.16 : 0;
    const rightTwitch = rightCycle < 0.2 ? Math.sin((rightCycle / 0.2) * TWO_PI) * 0.14 : 0;

    let headY = HEAD_BASE_Y + breath * 0.004;
    let headRotX = Math.sin(elapsed * 1.45) * 0.035;
    let headRotY = Math.sin(elapsed * 0.85) * 0.08;
    let leftEarRotZ = LEFT_EAR_BASE_Z + leftTwitch;
    let rightEarRotZ = RIGHT_EAR_BASE_Z - rightTwitch;
    let leftEarRotX = -0.08 + Math.sin(elapsed * 2.1) * 0.03;
    let rightEarRotX = -0.08 + Math.sin(elapsed * 2.3 + 0.8) * 0.03;
    let tailRotX = Math.sin(elapsed * 3.8) * 0.1;

    if (petTimer > 0) {
      petTimer = Math.max(0, petTimer - clampedDt);
      const t = 1 - petTimer / PET_DURATION;

      // Two buoyant parabolic hops with squash-and-stretch and playful spin.
      const hopPhase = t * 2;
      const localHop = hopPhase < 1 ? hopPhase : hopPhase - 1;
      const hopHeight = hopPhase < 1 ? 0.21 : 0.13;
      const arc = 4 * localHop * (1 - localHop);
      bodyY = BODY_BASE_Y + arc * hopHeight;

      const stretch = (arc - 0.35) * 0.18;
      bodyScaleY += stretch;
      bodyScaleX -= stretch * 0.45;
      bodyScaleZ -= stretch * 0.45;
      bodyRotY = Math.sin(t * Math.PI) * TWO_PI;

      const wiggle = Math.sin(t * TWO_PI * 4) * (1 - t);
      headRotX += -0.14 * (1 - t);
      headRotY = wiggle * 0.18;
      leftEarRotZ = LEFT_EAR_BASE_Z + 0.18 * wiggle;
      rightEarRotZ = RIGHT_EAR_BASE_Z + 0.18 * wiggle;
      leftEarRotX = -0.18 + wiggle * 0.1;
      rightEarRotX = -0.18 - wiggle * 0.1;
      tailRotX = Math.sin(t * TWO_PI * 6) * 0.38;

      const visible = petTimer > 0;
      for (let i = 0; i < sparkles.length; i += 1) {
        const s = sparkles[i];
        const st = Math.max(0, Math.min(1, t * 1.15 - s.phaseOffset));
        const show = visible && st > 0 && st < 1;
        s.mesh.visible = show;
        if (show) {
          const theta = s.angle + st * 2.8;
          s.mesh.position.set(
            Math.cos(theta) * s.orbitRadius,
            0.34 + st * 0.42,
            Math.sin(theta) * s.orbitRadius,
          );
          s.mesh.rotation.y = theta * 2;
          s.mesh.scale.setScalar(Math.sin(st * Math.PI) * 1.1);
        }
      }
    } else {
      for (let i = 0; i < sparkles.length; i += 1) {
        sparkles[i].mesh.visible = false;
      }
    }

    bodyPivot.position.y = bodyY;
    bodyPivot.scale.set(bodyScaleX, bodyScaleY, bodyScaleZ);
    bodyPivot.rotation.y = bodyRotY;

    headPivot.position.y = headY;
    headPivot.rotation.x = headRotX;
    headPivot.rotation.y = headRotY;

    leftEarPivot.rotation.z = leftEarRotZ;
    leftEarPivot.rotation.x = leftEarRotX;
    rightEarPivot.rotation.z = rightEarRotZ;
    rightEarPivot.rotation.x = rightEarRotX;
    tailPivot.rotation.x = tailRotX;
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    root.removeFromParent();
    for (let i = 0; i < geometries.length; i += 1) {
      geometries[i].dispose();
    }
    for (let i = 0; i < materials.length; i += 1) {
      materials[i].dispose();
    }
    geometries.length = 0;
    materials.length = 0;
  };

  return {
    root,
    get petCount(): number {
      return petCount;
    },
    get isHappy(): boolean {
      return petTimer > 0;
    },
    update,
    pet: triggerPet,
    onPet: triggerPet,
    dispose,
  };
}
