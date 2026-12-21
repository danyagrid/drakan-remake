import * as THREE from 'three';

export type HazardPosition = Readonly<THREE.Vector3> | readonly [number, number, number];

export interface AltarAuraOptions {
  /** Primary glow color (default golden-amber `0xf5b942`). */
  color?: THREE.ColorRepresentation;
  /** Hexagonal ring radius in meters (default `1.25`). */
  radius?: number;
  /** Rising ember column height in meters (default `2.6`). */
  height?: number;
  /** Number of orbiting ember motes (default `14`, clamped `4..24`). */
  moteCount?: number;
}

export interface BladeGlintOptions {
  /** Metallic sheen tint (default pale steel `0xdbeafe`). */
  color?: THREE.ColorRepresentation;
  /** Glint streak length in meters (default `1.15`). */
  length?: number;
  /** Pulse / sweep speed multiplier (default `1.0`). */
  speed?: number;
  /** Local offset relative to attached target or world position. */
  offset?: HazardPosition;
}

export interface HazardFxHandle {
  readonly group: THREE.Group;
  readonly auraCount: number;
  readonly glintCount: number;
  addAltarAura(
    pos: HazardPosition,
    colorOrOptions?: THREE.ColorRepresentation | AltarAuraOptions,
  ): number;
  addBladeGlint(
    target: THREE.Object3D | HazardPosition,
    options?: BladeGlintOptions,
  ): number;
  update(dt: number): void;
  clear(): void;
  dispose(): void;
}

interface EmberMote {
  mesh: THREE.Mesh;
  angle: number;
  radiusScale: number;
  phase: number;
  speed: number;
  riseSpeed: number;
}

interface AltarAuraRuntime {
  id: number;
  root: THREE.Group;
  ringMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  beamMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
  moteMat: THREE.MeshBasicMaterial;
  radius: number;
  height: number;
  phaseOffset: number;
  motes: EmberMote[];
}

interface BladeGlintRuntime {
  id: number;
  holder: THREE.Group;
  parent: THREE.Object3D;
  streakA: THREE.Mesh;
  streakB: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  length: number;
  speed: number;
  phaseOffset: number;
}

const DEFAULT_ALTAR_COLOR = 0xf5b942;
const DEFAULT_GLINT_COLOR = 0xdbeafe;
const TWO_PI = Math.PI * 2;

function readPosition(pos: HazardPosition, out: THREE.Object3D): void {
  if (Array.isArray(pos)) {
    out.position.set(pos[0], pos[1], pos[2]);
  } else {
    const v = pos as Readonly<THREE.Vector3>;
    out.position.set(v.x, v.y, v.z);
  }
}

/**
 * Lightweight, zero-per-frame-allocation Three.js VFX helper for temple & altar set-pieces:
 * - Pulsing hexagonal golden-amber auras + rising ember motes (Soul Crystal reliquary, Arokh altar)
 * - Subtle metallic reflection glints for swinging pendulums & sliding wall blades
 */
export function createHazardFx(scene: THREE.Object3D): HazardFxHandle {
  const group = new THREE.Group();
  group.name = 'hazard_fx_root';
  scene.add(group);

  // Shared geometries built once and disposed in dispose().
  const hexRingGeo = new THREE.RingGeometry(0.78, 1.0, 6);
  hexRingGeo.rotateX(-Math.PI * 0.5);

  const hexCoreGeo = new THREE.CircleGeometry(0.76, 6);
  hexCoreGeo.rotateX(-Math.PI * 0.5);

  const beamGeo = new THREE.CylinderGeometry(0.38, 0.72, 1.0, 6, 1, true);
  beamGeo.translate(0, 0.5, 0);

  const moteGeo = new THREE.OctahedronGeometry(0.045, 0);
  const glintGeo = new THREE.PlaneGeometry(1.0, 0.085);

  const auras: AltarAuraRuntime[] = [];
  const glints: BladeGlintRuntime[] = [];
  let nextId = 1;
  let elapsed = 0;
  let disposed = false;

  const addAltarAura = (
    pos: HazardPosition,
    colorOrOptions?: THREE.ColorRepresentation | AltarAuraOptions,
  ): number => {
    if (disposed) {
      return -1;
    }

    const opts: AltarAuraOptions =
      typeof colorOrOptions === 'object' && colorOrOptions !== null && !('isColor' in colorOrOptions)
        ? colorOrOptions
        : { color: colorOrOptions };

    const color = opts.color ?? DEFAULT_ALTAR_COLOR;
    const radius = Math.max(0.4, opts.radius ?? 1.25);
    const height = Math.max(0.8, opts.height ?? 2.6);
    const moteCount = Math.max(4, Math.min(24, Math.floor(opts.moteCount ?? 14)));

    const root = new THREE.Group();
    root.name = `altar_aura_${nextId}`;
    readPosition(pos, root);

    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const moteMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const ringMesh = new THREE.Mesh(hexRingGeo, ringMat);
    ringMesh.position.y = 0.04;
    ringMesh.scale.set(radius, 1, radius);

    const coreMesh = new THREE.Mesh(hexCoreGeo, coreMat);
    coreMesh.position.y = 0.03;
    coreMesh.scale.set(radius, 1, radius);

    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.y = 0.04;
    beamMesh.scale.set(radius * 0.92, height * 0.72, radius * 0.92);

    root.add(ringMesh, coreMesh, beamMesh);

    const motes: EmberMote[] = [];
    for (let i = 0; i < moteCount; i += 1) {
      const mesh = new THREE.Mesh(moteGeo, moteMat);
      const angle = (i / moteCount) * TWO_PI + Math.random() * 0.3;
      const radiusScale = 0.38 + Math.random() * 0.62;
      const phase = Math.random();
      const speed = 0.35 + Math.random() * 0.55;
      const riseSpeed = 0.24 + Math.random() * 0.24;
      mesh.position.set(
        Math.cos(angle) * radius * radiusScale,
        phase * height,
        Math.sin(angle) * radius * radiusScale,
      );
      root.add(mesh);
      motes.push({ mesh, angle, radiusScale, phase, speed, riseSpeed });
    }

    group.add(root);
    const id = nextId++;
    auras.push({
      id,
      root,
      ringMesh,
      coreMesh,
      beamMesh,
      ringMat,
      coreMat,
      beamMat,
      moteMat,
      radius,
      height,
      phaseOffset: (id * 1.37) % TWO_PI,
      motes,
    });
    return id;
  };

  const addBladeGlint = (
    target: THREE.Object3D | HazardPosition,
    options: BladeGlintOptions = {},
  ): number => {
    if (disposed) {
      return -1;
    }

    const holder = new THREE.Group();
    holder.name = `blade_glint_${nextId}`;
    const isObject = typeof target === 'object' && target !== null && 'isObject3D' in target;
    const parent: THREE.Object3D = isObject ? (target as THREE.Object3D) : group;

    if (!isObject) {
      readPosition(target as HazardPosition, holder);
    }
    if (options.offset) {
      if (Array.isArray(options.offset)) {
        holder.position.x += options.offset[0];
        holder.position.y += options.offset[1];
        holder.position.z += options.offset[2];
      } else {
        const off = options.offset as Readonly<THREE.Vector3>;
        holder.position.x += off.x;
        holder.position.y += off.y;
        holder.position.z += off.z;
      }
    }

    const length = Math.max(0.25, options.length ?? 1.15);
    const mat = new THREE.MeshBasicMaterial({
      color: options.color ?? DEFAULT_GLINT_COLOR,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const streakA = new THREE.Mesh(glintGeo, mat);
    streakA.scale.set(length, 1, 1);

    const streakB = new THREE.Mesh(glintGeo, mat);
    streakB.scale.set(length, 1, 1);
    streakB.rotation.y = Math.PI * 0.5;

    holder.add(streakA, streakB);
    parent.add(holder);

    const id = nextId++;
    glints.push({
      id,
      holder,
      parent,
      streakA,
      streakB,
      mat,
      length,
      speed: Math.max(0.2, options.speed ?? 1.0),
      phaseOffset: (id * 2.11) % TWO_PI,
    });
    return id;
  };

  const update = (dt: number): void => {
    if (disposed || dt <= 0) {
      return;
    }
    elapsed += dt;

    for (let i = 0; i < auras.length; i += 1) {
      const a = auras[i];
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.2 + a.phaseOffset);
      const slow = 0.5 + 0.5 * Math.sin(elapsed * 0.95 + a.phaseOffset * 1.7);

      const ringScale = a.radius * (0.97 + pulse * 0.06);
      a.ringMesh.scale.set(ringScale, 1, ringScale);
      a.ringMesh.rotation.y = elapsed * 0.22 + a.phaseOffset;
      a.ringMat.opacity = 0.46 + pulse * 0.34;

      const coreScale = a.radius * (0.9 + slow * 0.14);
      a.coreMesh.scale.set(coreScale, 1, coreScale);
      a.coreMat.opacity = 0.1 + pulse * 0.16;

      a.beamMesh.rotation.y = -elapsed * 0.16;
      a.beamMesh.scale.y = a.height * (0.64 + slow * 0.16);
      a.beamMat.opacity = 0.07 + pulse * 0.09;

      for (let m = 0; m < a.motes.length; m += 1) {
        const mote = a.motes[m];
        mote.phase = (mote.phase + mote.riseSpeed * dt) % 1;
        const swirl = mote.angle + elapsed * mote.speed + mote.phase * 1.8;
        const radial = a.radius * mote.radiusScale * (1 - mote.phase * 0.48);
        const y = 0.08 + mote.phase * a.height;
        const scale = Math.sin(mote.phase * Math.PI) * 1.25;

        mote.mesh.position.set(Math.cos(swirl) * radial, y, Math.sin(swirl) * radial);
        mote.mesh.rotation.y = swirl;
        mote.mesh.rotation.x = elapsed * 2.1 + mote.angle;
        mote.mesh.scale.setScalar(scale > 0.02 ? scale : 0.001);
      }
    }

    for (let i = 0; i < glints.length; i += 1) {
      const g = glints[i];
      const wave = 0.5 + 0.5 * Math.sin(elapsed * 2.6 * g.speed + g.phaseOffset);
      // Sharp glint spike so traps gleam rhythmically without washing out dim corridors.
      const glint = wave * wave * wave;
      const offset = (wave - 0.5) * g.length * 0.32;
      g.mat.opacity = 0.12 + glint * 0.68;
      g.streakA.position.x = offset;
      g.streakB.position.z = offset;
      g.streakA.scale.set(g.length * (0.68 + glint * 0.48), 0.7 + glint * 0.9, 1);
      g.streakB.scale.set(g.length * (0.68 + glint * 0.48), 0.7 + glint * 0.9, 1);
    }
  };

  const clear = (): void => {
    for (let i = 0; i < auras.length; i += 1) {
      const a = auras[i];
      a.root.removeFromParent();
      a.ringMat.dispose();
      a.coreMat.dispose();
      a.beamMat.dispose();
      a.moteMat.dispose();
    }
    auras.length = 0;

    for (let i = 0; i < glints.length; i += 1) {
      const g = glints[i];
      g.parent.remove(g.holder);
      g.mat.dispose();
    }
    glints.length = 0;
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    clear();
    group.removeFromParent();
    hexRingGeo.dispose();
    hexCoreGeo.dispose();
    beamGeo.dispose();
    moteGeo.dispose();
    glintGeo.dispose();
  };

  return {
    group,
    get auraCount(): number {
      return auras.length;
    },
    get glintCount(): number {
      return glints.length;
    },
    addAltarAura,
    addBladeGlint,
    update,
    clear,
    dispose,
  };
}
