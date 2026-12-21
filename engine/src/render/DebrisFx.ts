import * as THREE from 'three';

export type DebrisKind = 'barrel' | 'crate';

export type DebrisOrigin = Readonly<THREE.Vector3> | readonly [number, number, number];

export interface DebrisBounceHit {
  hit: boolean;
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

/**
 * Optional world collision hook invoked per active debris particle step.
 * Return `true` or set `outHit.hit = true` and populate `outHit.point` & `outHit.normal`.
 */
export type DebrisBounceResolver = (
  prevPos: Readonly<THREE.Vector3>,
  nextPos: Readonly<THREE.Vector3>,
  outHit: DebrisBounceHit,
) => boolean | void;

export interface DebrisFxOptions {
  /** Maximum simultaneous pooled debris pieces (default 72). */
  poolSize?: number;
  /** Downward gravity acceleration in m/s² (default 17.5). */
  gravity?: number;
  /** Whether debris pieces cast shadows (default false for 60 FPS safety). */
  castShadow?: boolean;
  /** Whether debris pieces receive shadows (default true). */
  receiveShadow?: boolean;
}

export interface DebrisFxHandle {
  readonly group: THREE.Group;
  readonly activeCount: number;
  spawnBurst(origin: DebrisOrigin, kind: DebrisKind, count?: number): void;
  update(dt: number, resolveBounce?: DebrisBounceResolver): void;
  clear(): void;
  dispose(): void;
}

interface DebrisParticle {
  mesh: THREE.Mesh;
  active: boolean;
  settled: boolean;
  life: number;
  maxLife: number;
  fadeDuration: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  restitution: number;
  friction: number;
  radius: number;
  fallbackFloorY: number;
  baseSx: number;
  baseSy: number;
  baseSz: number;
  isHoop: boolean;
}

const DEFAULT_POOL_SIZE = 72;
const DEFAULT_GRAVITY = 17.5;
const DEFAULT_BARREL_COUNT = 14;
const DEFAULT_CRATE_COUNT = 13;
const FADE_DURATION_SEC = 0.65;
const MAX_STEP_DT = 0.05;
const TWO_PI = Math.PI * 2;
const AIR_DRAG_PER_SEC = 0.45;
const SETTLE_SPEED_SQ = 0.14;
const MICRO_BOUNCE_THRESHOLD = 0.75;

function readOrigin(origin: DebrisOrigin, out: THREE.Vector3): void {
  if (Array.isArray(origin)) {
    out.set(origin[0], origin[1], origin[2]);
  } else {
    const vec = origin as Readonly<THREE.Vector3>;
    out.set(vec.x, vec.y, vec.z);
  }
}

/**
 * Self-contained, zero-per-frame-allocation pooled Three.js debris FX module
 * for destructible wooden barrels (staves, splinters, lid chunks, iron hoops)
 * and crates (slats, splinters, corner boards).
 */
export function createDebrisFx(
  scene: THREE.Object3D,
  options: DebrisFxOptions = {},
): DebrisFxHandle {
  const poolSize = Math.max(12, Math.floor(options.poolSize ?? DEFAULT_POOL_SIZE));
  const gravity = options.gravity ?? DEFAULT_GRAVITY;
  const castShadow = options.castShadow ?? false;
  const receiveShadow = options.receiveShadow ?? true;

  const group = new THREE.Group();
  group.name = 'debris_fx_pool';

  // Shared geometries & materials (disposed once in dispose()).
  const plankGeo = new THREE.BoxGeometry(0.14, 0.036, 0.44);
  const splinterGeo = new THREE.BoxGeometry(0.05, 0.028, 0.28);
  const lidGeo = new THREE.BoxGeometry(0.24, 0.035, 0.26);
  const hoopGeo = new THREE.TorusGeometry(0.24, 0.017, 5, 14, Math.PI * 1.15);

  const barrelOakMat = new THREE.MeshStandardMaterial({
    color: 0x6b4423,
    roughness: 0.88,
    metalness: 0.04,
  });
  const cratePineMat = new THREE.MeshStandardMaterial({
    color: 0x8f6234,
    roughness: 0.86,
    metalness: 0.03,
  });
  const splinterMat = new THREE.MeshStandardMaterial({
    color: 0x9c6e3b,
    roughness: 0.92,
    metalness: 0.02,
  });
  const ironHoopMat = new THREE.MeshStandardMaterial({
    color: 0x3b3d42,
    roughness: 0.48,
    metalness: 0.72,
  });

  const pool: DebrisParticle[] = [];
  for (let i = 0; i < poolSize; i += 1) {
    const mesh = new THREE.Mesh(plankGeo, barrelOakMat);
    mesh.visible = false;
    mesh.frustumCulled = true;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    group.add(mesh);

    pool.push({
      mesh,
      active: false,
      settled: false,
      life: 0,
      maxLife: 1,
      fadeDuration: FADE_DURATION_SEC,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      restitution: 0.34,
      friction: 0.62,
      radius: 0.05,
      fallbackFloorY: 0,
      baseSx: 1,
      baseSy: 1,
      baseSz: 1,
      isHoop: false,
    });
  }

  scene.add(group);

  // Pre-allocated scratch math objects (zero allocations in spawnBurst / update).
  const _origin = new THREE.Vector3();
  const _prevPos = new THREE.Vector3();
  const _nextPos = new THREE.Vector3();
  const _normal = new THREE.Vector3(0, 1, 0);
  const _outHit: DebrisBounceHit = {
    hit: false,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
  };

  let nextIdx = 0;
  let activeCount = 0;
  let disposed = false;

  const spawnBurst = (origin: DebrisOrigin, kind: DebrisKind, count?: number): void => {
    if (disposed) {
      return;
    }

    const defaultCount = kind === 'barrel' ? DEFAULT_BARREL_COUNT : DEFAULT_CRATE_COUNT;
    const requested = count !== undefined ? Math.max(1, Math.min(poolSize, Math.floor(count))) : defaultCount;
    readOrigin(origin, _origin);

    const hoopTarget = kind === 'barrel' ? Math.min(3, Math.max(2, Math.floor(requested * 0.2))) : 0;
    const lidTarget = Math.max(1, Math.floor(requested * 0.18));
    const plankTarget = Math.max(2, Math.floor(requested * 0.42));
    const fallbackFloorY = _origin.y - 0.38;

    for (let i = 0; i < requested; i += 1) {
      const p = pool[nextIdx];
      nextIdx = (nextIdx + 1) % poolSize;

      if (!p.active) {
        activeCount += 1;
      }

      let isHoop = false;
      if (i < hoopTarget) {
        isHoop = true;
        p.mesh.geometry = hoopGeo;
        p.mesh.material = ironHoopMat;
        p.restitution = 0.44;
        p.friction = 0.72;
        p.radius = 0.045;
        p.baseSx = 0.88 + Math.random() * 0.28;
        p.baseSy = 0.88 + Math.random() * 0.24;
        p.baseSz = 0.88 + Math.random() * 0.28;
      } else if (i < hoopTarget + lidTarget) {
        p.mesh.geometry = lidGeo;
        p.mesh.material = kind === 'barrel' ? barrelOakMat : cratePineMat;
        p.restitution = 0.3;
        p.friction = 0.58;
        p.radius = 0.055;
        p.baseSx = 0.75 + Math.random() * 0.42;
        p.baseSy = 0.85 + Math.random() * 0.35;
        p.baseSz = 0.72 + Math.random() * 0.45;
      } else if (i < hoopTarget + lidTarget + plankTarget) {
        p.mesh.geometry = plankGeo;
        p.mesh.material = kind === 'barrel' ? barrelOakMat : cratePineMat;
        p.restitution = 0.34;
        p.friction = 0.62;
        p.radius = 0.048;
        p.baseSx = 0.78 + Math.random() * 0.42;
        p.baseSy = 0.82 + Math.random() * 0.36;
        p.baseSz = 0.72 + Math.random() * 0.55;
      } else {
        p.mesh.geometry = splinterGeo;
        p.mesh.material = splinterMat;
        p.restitution = 0.36;
        p.friction = 0.64;
        p.radius = 0.032;
        p.baseSx = 0.7 + Math.random() * 0.65;
        p.baseSy = 0.75 + Math.random() * 0.5;
        p.baseSz = 0.65 + Math.random() * 0.8;
      }

      const angle = (i / requested) * TWO_PI + (Math.random() - 0.5) * 0.48;
      const radialOffset = 0.08 + Math.random() * 0.22;
      const verticalOffset = (Math.random() - 0.35) * 0.32;
      const speed = 1.8 + Math.random() * 2.8;

      p.active = true;
      p.settled = false;
      p.isHoop = isHoop;
      p.maxLife = 2.8 + Math.random() * 1.4;
      p.life = p.maxLife;
      p.fadeDuration = FADE_DURATION_SEC;
      p.fallbackFloorY = fallbackFloorY;

      p.vx = Math.cos(angle) * speed;
      p.vy = 2.2 + Math.random() * 3.0;
      p.vz = Math.sin(angle) * speed;
      p.rx = (Math.random() - 0.5) * 14;
      p.ry = (Math.random() - 0.5) * 12;
      p.rz = (Math.random() - 0.5) * 14;

      p.mesh.position.set(
        _origin.x + Math.cos(angle) * radialOffset,
        _origin.y + verticalOffset,
        _origin.z + Math.sin(angle) * radialOffset,
      );
      p.mesh.rotation.set(
        Math.random() * TWO_PI,
        Math.random() * TWO_PI,
        Math.random() * TWO_PI,
      );
      p.mesh.scale.set(p.baseSx, p.baseSy, p.baseSz);
      p.mesh.visible = true;
    }
  };

  const update = (dt: number, resolveBounce?: DebrisBounceResolver): void => {
    if (disposed || dt <= 0 || activeCount === 0) {
      return;
    }

    const stepDt = dt > MAX_STEP_DT ? MAX_STEP_DT : dt;
    const airDrag = Math.max(0, 1 - AIR_DRAG_PER_SEC * stepDt);

    for (let i = 0; i < poolSize; i += 1) {
      const p = pool[i];
      if (!p.active) {
        continue;
      }

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.settled = false;
        p.life = 0;
        p.mesh.visible = false;
        activeCount -= 1;
        continue;
      }

      if (!p.settled) {
        _prevPos.copy(p.mesh.position);

        p.vy -= gravity * stepDt;
        p.vx *= airDrag;
        p.vz *= airDrag;

        _nextPos.set(
          _prevPos.x + p.vx * stepDt,
          _prevPos.y + p.vy * stepDt,
          _prevPos.z + p.vz * stepDt,
        );

        let collided = false;
        if (resolveBounce) {
          _outHit.hit = false;
          _outHit.normal.set(0, 1, 0);
          _outHit.point.copy(_nextPos);
          const returnedHit = resolveBounce(_prevPos, _nextPos, _outHit);
          if (returnedHit || _outHit.hit) {
            collided = true;
            _normal.copy(_outHit.normal);
            const lenSq = _normal.lengthSq();
            if (lenSq > 1e-6) {
              _normal.divideScalar(Math.sqrt(lenSq));
            } else {
              _normal.set(0, 1, 0);
            }
            _nextPos.set(
              _outHit.point.x + _normal.x * p.radius,
              _outHit.point.y + _normal.y * p.radius,
              _outHit.point.z + _normal.z * p.radius,
            );
          }
        } else if (_nextPos.y < p.fallbackFloorY + p.radius) {
          collided = true;
          _normal.set(0, 1, 0);
          _nextPos.y = p.fallbackFloorY + p.radius;
        }

        if (collided) {
          const vn = p.vx * _normal.x + p.vy * _normal.y + p.vz * _normal.z;
          if (vn < 0) {
            const tx = p.vx - vn * _normal.x;
            const ty = p.vy - vn * _normal.y;
            const tz = p.vz - vn * _normal.z;

            const bounceSpeed =
              Math.abs(vn) < MICRO_BOUNCE_THRESHOLD && _normal.y > 0.6
                ? 0
                : -vn * p.restitution;

            p.vx = tx * p.friction + _normal.x * bounceSpeed;
            p.vy = ty * p.friction + _normal.y * bounceSpeed;
            p.vz = tz * p.friction + _normal.z * bounceSpeed;
          }

          p.rx *= 0.52;
          p.ry *= 0.52;
          p.rz *= 0.52;

          const speedSq = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
          if (_normal.y > 0.6 && speedSq < SETTLE_SPEED_SQ) {
            p.settled = true;
            p.vx = 0;
            p.vy = 0;
            p.vz = 0;
            p.rx = 0;
            p.ry = 0;
            p.rz = 0;
            // Rest boards/hoops naturally flat on walkable ground.
            if (p.isHoop) {
              p.mesh.rotation.x = Math.PI * 0.5;
              p.mesh.rotation.z = 0;
            } else {
              p.mesh.rotation.x = 0;
              p.mesh.rotation.z = 0;
            }
          }
        }

        p.mesh.position.copy(_nextPos);

        if (!p.settled) {
          p.mesh.rotation.x += p.rx * stepDt;
          p.mesh.rotation.y += p.ry * stepDt;
          p.mesh.rotation.z += p.rz * stepDt;
        }
      }

      if (p.life < p.fadeDuration) {
        const t = Math.max(0, p.life / p.fadeDuration);
        const eased = t * t * (3 - 2 * t);
        p.mesh.scale.set(p.baseSx * eased, p.baseSy * eased, p.baseSz * eased);
      }
    }
  };

  const clear = (): void => {
    for (let i = 0; i < poolSize; i += 1) {
      const p = pool[i];
      p.active = false;
      p.settled = false;
      p.life = 0;
      p.mesh.visible = false;
    }
    activeCount = 0;
    nextIdx = 0;
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    clear();
    group.removeFromParent();
    plankGeo.dispose();
    splinterGeo.dispose();
    lidGeo.dispose();
    hoopGeo.dispose();
    barrelOakMat.dispose();
    cratePineMat.dispose();
    splinterMat.dispose();
    ironHoopMat.dispose();
  };

  return {
    group,
    get activeCount(): number {
      return activeCount;
    },
    spawnBurst,
    update,
    clear,
    dispose,
  };
}
