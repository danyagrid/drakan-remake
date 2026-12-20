import * as THREE from 'three';
import type { LevelData, WaterVolumeDef } from '../core/types';

interface RectXZ {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ProceduralArenaResult {
  collidableGroup: THREE.Group;
  visualOnlyGroup: THREE.Group;
  waterMeshes: THREE.Mesh[];
  dispose: () => void;
}

function subtractRect(rects: RectXZ[], hole: RectXZ): RectXZ[] {
  const result: RectXZ[] = [];
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    const noOverlap =
      hole.maxX <= r.minX ||
      hole.minX >= r.maxX ||
      hole.maxZ <= r.minZ ||
      hole.minZ >= r.maxZ;
    if (noOverlap) {
      result.push(r);
      continue;
    }

    const ix0 = Math.max(r.minX, hole.minX);
    const ix1 = Math.min(r.maxX, hole.maxX);
    const iz0 = Math.max(r.minZ, hole.minZ);
    const iz1 = Math.min(r.maxZ, hole.maxZ);

    if (r.minZ < iz0) {
      result.push({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: iz0 });
    }
    if (iz1 < r.maxZ) {
      result.push({ minX: r.minX, maxX: r.maxX, minZ: iz1, maxZ: r.maxZ });
    }
    if (r.minX < ix0) {
      result.push({ minX: r.minX, maxX: ix0, minZ: iz0, maxZ: iz1 });
    }
    if (ix1 < r.maxX) {
      result.push({ minX: ix1, maxX: r.maxX, minZ: iz0, maxZ: iz1 });
    }
  }
  return result;
}

function createStoneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3b414c';
    ctx.fillRect(0, 0, 256, 256);

    const tile = 64;
    for (let y = 0; y < 256; y += tile) {
      for (let x = 0; x < 256; x += tile) {
        const shade = 52 + ((x * 13 + y * 29) % 24);
        ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 12})`;
        ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      }
    }

    ctx.strokeStyle = '#252a33';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 256; i += tile) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  return tex;
}

function addBoxMesh(
  parent: THREE.Group,
  material: THREE.Material,
  geometries: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  geometries.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function addRampMesh(
  parent: THREE.Group,
  material: THREE.Material,
  geometries: THREE.BufferGeometry[],
  widthX: number,
  lengthZ: number,
  heightY: number,
  centerX: number,
  baseY: number,
  centerZ: number,
  slopeDir: '+z' | '-z',
): THREE.Mesh {
  // Right-triangular prism ramp sitting cleanly on baseY.
  const hw = widthX * 0.5;
  const hl = lengthZ * 0.5;
  const y0 = baseY;
  const y1 = baseY + heightY;
  const zLow = slopeDir === '-z' ? hl : -hl;
  const zHigh = slopeDir === '-z' ? -hl : hl;

  const verts = new Float32Array([
    // Sloped top
    -hw, y0, zLow, hw, y0, zLow, hw, y1, zHigh,
    -hw, y0, zLow, hw, y1, zHigh, -hw, y1, zHigh,
    // Bottom
    -hw, y0, -hl, hw, y0, hl, hw, y0, -hl,
    -hw, y0, -hl, -hw, y0, hl, hw, y0, hl,
    // Vertical back face at zHigh
    -hw, y0, zHigh, -hw, y1, zHigh, hw, y1, zHigh,
    -hw, y0, zHigh, hw, y1, zHigh, hw, y0, zHigh,
    // Left side (-hw)
    -hw, y0, zLow, -hw, y1, zHigh, -hw, y0, zHigh,
    // Right side (+hw)
    hw, y0, zLow, hw, y0, zHigh, hw, y1, zHigh,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  geometries.push(geo);

  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(centerX, 0, centerZ);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function buildProceduralArena(level: LevelData): ProceduralArenaResult {
  const collidableGroup = new THREE.Group();
  collidableGroup.name = 'procedural_arena_collidable';

  const visualOnlyGroup = new THREE.Group();
  visualOnlyGroup.name = 'procedural_arena_visual';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const waterMeshes: THREE.Mesh[] = [];

  const stoneTex = createStoneTexture();
  textures.push(stoneTex);

  const groundMat = new THREE.MeshStandardMaterial({
    color: '#9aa4b4',
    map: stoneTex,
    roughness: 0.9,
    metalness: 0.06,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#677080',
    roughness: 0.85,
    metalness: 0.08,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: '#7f899c',
    roughness: 0.78,
    metalness: 0.12,
  });
  const basinMat = new THREE.MeshStandardMaterial({
    color: '#2e4152',
    roughness: 0.92,
    metalness: 0.05,
  });
  const waterSurfaceMat = new THREE.MeshStandardMaterial({
    color: '#1b607a',
    emissive: '#082532',
    emissiveIntensity: 0.45,
    roughness: 0.15,
    metalness: 0.15,
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  materials.push(groundMat, stoneMat, accentMat, basinMat, waterSurfaceMat);

  // Compute courtyard extent dynamically from spawn, water volumes, and entities.
  let minX = -22;
  let maxX = 22;
  let minZ = -32;
  let maxZ = 14;

  const expand = (x: number, z: number, pad: number): void => {
    if (x - pad < minX) minX = x - pad;
    if (x + pad > maxX) maxX = x + pad;
    if (z - pad < minZ) minZ = z - pad;
    if (z + pad > maxZ) maxZ = z + pad;
  };

  expand(level.spawns.player.position[0], level.spawns.player.position[2], 12);
  for (let i = 0; i < level.waterVolumes.length; i += 1) {
    const b = level.waterVolumes[i].bounds;
    expand(b[0][0], b[0][2], 8);
    expand(b[1][0], b[1][2], 8);
  }
  for (let i = 0; i < level.entities.length; i += 1) {
    const p = level.entities[i].position;
    expand(p[0], p[2], 6);
  }

  // Subtract every water volume footprint from the main y=0 ground slab.
  let floorRects: RectXZ[] = [{ minX, maxX, minZ, maxZ }];
  for (let i = 0; i < level.waterVolumes.length; i += 1) {
    const b = level.waterVolumes[i].bounds;
    floorRects = subtractRect(floorRects, {
      minX: b[0][0],
      maxX: b[1][0],
      minZ: b[0][2],
      maxZ: b[1][2],
    });
  }

  const slabThickness = 0.6;
  for (let i = 0; i < floorRects.length; i += 1) {
    const r = floorRects[i];
    const w = r.maxX - r.minX;
    const d = r.maxZ - r.minZ;
    if (w <= 0.01 || d <= 0.01) {
      continue;
    }
    addBoxMesh(
      collidableGroup,
      groundMat,
      geometries,
      w,
      slabThickness,
      d,
      (r.minX + r.maxX) * 0.5,
      -slabThickness * 0.5,
      (r.minZ + r.maxZ) * 0.5,
      false,
      true,
    );
  }

  // Build sunken basin geometry + entry ramp + translucent water surface for each water volume.
  const spawnX = level.spawns.player.position[0];
  const spawnZ = level.spawns.player.position[2];

  for (let i = 0; i < level.waterVolumes.length; i += 1) {
    buildWaterBasin(level.waterVolumes[i], spawnX, spawnZ);
  }

  // Build ramp + stairs + elevated platform in an open zone clear of water volumes.
  const platX = -11.5;
  const platZ = -4.0;
  const platW = 4.6;
  const platD = 4.0;
  const platH = 2.4;

  const platformOverlapsWater = level.waterVolumes.some((v) => {
    const b = v.bounds;
    return platX + 3.0 > b[0][0] && platX - 3.0 < b[1][0] && platZ + 7.5 > b[0][2] && platZ - 7.5 < b[1][2];
  });

  if (!platformOverlapsWater) {
    addBoxMesh(collidableGroup, stoneMat, geometries, platW, platH, platD, platX, platH * 0.5, platZ);

    // Ramp climbing up toward -Z onto the platform front (+Z side).
    addRampMesh(collidableGroup, accentMat, geometries, platW * 0.72, 6.0, platH, platX, 0, platZ + platD * 0.5 + 3.0, '-z');

    // 10 stairs descending on the opposite (-Z) side: 0.24m rise, 0.36m tread.
    const stepCount = 10;
    const stepRise = platH / stepCount;
    const stepTread = 0.36;
    for (let s = 0; s < stepCount; s += 1) {
      const h = platH - s * stepRise;
      const z = platZ - platD * 0.5 - stepTread * 0.5 - s * stepTread;
      addBoxMesh(collidableGroup, accentMat, geometries, platW * 0.72, h, stepTread, platX, h * 0.5, z);
    }
  }

  // Build stone archway framing the first door entity if present, otherwise forward-right of spawn.
  const doorEntity = level.entities.find((e) => e.type === 'door');
  const archX = doorEntity ? doorEntity.position[0] : spawnX + 9.0;
  const archZ = doorEntity ? doorEntity.position[2] : spawnZ - 9.0;
  const archGap = 3.2;
  const pillarW = 1.1;
  const pillarH = 4.6;
  addBoxMesh(collidableGroup, stoneMat, geometries, pillarW, pillarH, 1.2, archX - (archGap * 0.5 + pillarW * 0.5), pillarH * 0.5, archZ);
  addBoxMesh(collidableGroup, stoneMat, geometries, pillarW, pillarH, 1.2, archX + (archGap * 0.5 + pillarW * 0.5), pillarH * 0.5, archZ);
  addBoxMesh(collidableGroup, accentMat, geometries, archGap + pillarW * 2 + 0.6, 0.9, 1.4, archX, pillarH + 0.45, archZ);

  const leftWingCenter = archX - (archGap * 0.5 + pillarW + 2.2);
  const leftWingOverlapsWater = level.waterVolumes.some((v) => {
    const b = v.bounds;
    return leftWingCenter + 2.2 > b[0][0] && leftWingCenter - 2.2 < b[1][0] && archZ + 0.6 > b[0][2] && archZ - 0.6 < b[1][2];
  });
  if (!leftWingOverlapsWater) {
    addBoxMesh(collidableGroup, stoneMat, geometries, 4.4, 2.9, 0.9, leftWingCenter, 1.45, archZ);
  } else {
    addBoxMesh(collidableGroup, stoneMat, geometries, 2.4, 2.8, 0.9, archX - (archGap * 0.5 + pillarW + 1.2), 1.4, archZ);
  }
  addBoxMesh(collidableGroup, stoneMat, geometries, 5.2, 3.2, 0.9, archX + (archGap * 0.5 + pillarW + 2.6), 1.6, archZ);

  // Place solid stone pedestals beneath elevated lever entities so they never float in midair.
  for (let i = 0; i < level.entities.length; i += 1) {
    const entity = level.entities[i];
    if (entity.type === 'lever' && entity.position[1] > 0.25) {
      const h = entity.position[1];
      addBoxMesh(
        collidableGroup,
        accentMat,
        geometries,
        0.65,
        h,
        0.65,
        entity.position[0],
        h * 0.5,
        entity.position[2],
      );
    }
  }

  // Add ruined perimeter walls around the courtyard.
  const wallThick = 1.2;
  const courtyardW = maxX - minX;
  const courtyardD = maxZ - minZ;
  const midX = (minX + maxX) * 0.5;
  const midZ = (minZ + maxZ) * 0.5;

  addBoxMesh(collidableGroup, stoneMat, geometries, courtyardW + wallThick, 4.0, wallThick, midX, 2.0, minZ - wallThick * 0.5);
  addBoxMesh(collidableGroup, stoneMat, geometries, courtyardW + wallThick, 3.4, wallThick, midX, 1.7, maxZ + wallThick * 0.5);
  addBoxMesh(collidableGroup, stoneMat, geometries, wallThick, 4.4, courtyardD, minX - wallThick * 0.5, 2.2, midZ);
  addBoxMesh(collidableGroup, stoneMat, geometries, wallThick, 3.6, courtyardD, maxX + wallThick * 0.5, 1.8, midZ);

  // Decorative corner pillars and broken walls for depth and wall-clip testing.
  const pillarOffsets: Array<[number, number, number]> = [
    [minX + 4, minZ + 4, 5.2],
    [maxX - 4, minZ + 4, 4.6],
    [minX + 4, maxZ - 4, 4.0],
    [maxX - 4, maxZ - 4, 4.8],
    [spawnX + 5.5, spawnZ - 3.5, 3.2],
  ];
  for (let i = 0; i < pillarOffsets.length; i += 1) {
    const [px, pz, ph] = pillarOffsets[i];
    addBoxMesh(collidableGroup, accentMat, geometries, 1.3, ph, 1.3, px, ph * 0.5, pz);
  }

  function buildWaterBasin(vol: WaterVolumeDef, refX: number, refZ: number): void {
    const bx0 = vol.bounds[0][0];
    const by0 = vol.bounds[0][1];
    const bz0 = vol.bounds[0][2];
    const bx1 = vol.bounds[1][0];
    const by1 = Math.max(0, vol.bounds[1][1]);
    const bz1 = vol.bounds[1][2];

    const w = bx1 - bx0;
    const d = bz1 - bz0;
    const cx = (bx0 + bx1) * 0.5;
    const cz = (bz0 + bz1) * 0.5;
    const basinDepth = Math.max(0.5, -by0);
    const wallThickBasin = 0.5;

    // Basin floor
    addBoxMesh(collidableGroup, basinMat, geometries, w + wallThickBasin * 2, 0.5, d + wallThickBasin * 2, cx, by0 - 0.25, cz, false, true);

    // Retaining walls around the pool cutout up to y=0.
    const wallY = by0 + basinDepth * 0.5;
    addBoxMesh(collidableGroup, basinMat, geometries, w + wallThickBasin * 2, basinDepth, wallThickBasin, cx, wallY, bz0 - wallThickBasin * 0.5, false, true);
    addBoxMesh(collidableGroup, basinMat, geometries, w + wallThickBasin * 2, basinDepth, wallThickBasin, cx, wallY, bz1 + wallThickBasin * 0.5, false, true);
    addBoxMesh(collidableGroup, basinMat, geometries, wallThickBasin, basinDepth, d, bx0 - wallThickBasin * 0.5, wallY, cz, false, true);
    addBoxMesh(collidableGroup, basinMat, geometries, wallThickBasin, basinDepth, d, bx1 + wallThickBasin * 0.5, wallY, cz, false, true);

    // Entry/exit ramp sitting inside the edge closest to player spawn so wading in/out is effortless.
    const rampLen = Math.min(d * 0.45, Math.max(3.6, basinDepth * 1.9));
    const rampW = Math.min(w * 0.42, 4.0);
    const rampSlopeDir: '+z' | '-z' = refZ >= cz ? '+z' : '-z';
    const rampCenterZ = rampSlopeDir === '+z' ? bz1 - rampLen * 0.5 : bz0 + rampLen * 0.5;
    const clampedRefX = Math.max(bx0 + rampW * 0.5 + 0.3, Math.min(bx1 - rampW * 0.5 - 0.3, refX));
    addRampMesh(collidableGroup, basinMat, geometries, rampW, rampLen, basinDepth, clampedRefX, by0, rampCenterZ, rampSlopeDir);

    // Translucent water surface mesh (non-collidable).
    const surfGeo = new THREE.PlaneGeometry(w, d, 8, 8);
    surfGeo.rotateX(-Math.PI * 0.5);
    geometries.push(surfGeo);
    const surfMesh = new THREE.Mesh(surfGeo, waterSurfaceMat);
    surfMesh.position.set(cx, vol.surfaceY, cz);
    surfMesh.renderOrder = 2;
    surfMesh.receiveShadow = false;
    surfMesh.castShadow = false;
    visualOnlyGroup.add(surfMesh);
    waterMeshes.push(surfMesh);

    // Keep unused upper bound referenced nicely via subtle waterline rim posts at corners.
    const rimH = Math.max(0.25, by1 + 0.25);
    const corners: Array<[number, number]> = [
      [bx0, bz0],
      [bx1, bz0],
      [bx0, bz1],
      [bx1, bz1],
    ];
    for (let c = 0; c < corners.length; c += 1) {
      addBoxMesh(collidableGroup, accentMat, geometries, 0.5, rimH, 0.5, corners[c][0], rimH * 0.5, corners[c][1]);
    }
  }

  return {
    collidableGroup,
    visualOnlyGroup,
    waterMeshes,
    dispose: () => {
      for (let i = 0; i < geometries.length; i += 1) {
        geometries[i].dispose();
      }
      for (let i = 0; i < materials.length; i += 1) {
        materials[i].dispose();
      }
      for (let i = 0; i < textures.length; i += 1) {
        textures[i].dispose();
      }
    },
  };
}
