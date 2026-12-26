import * as THREE from 'three';

/**
 * Potato graphics: draws MeshStandardMaterial surfaces with plain Lambert shading, about 40 % less work per pixel on a
 * software renderer (measured 28.7 -> 17.2 ms at 1280x720 with two torches).
 *
 * The swap lasts only for the draw call. Game code (hit flashes, skins, water) keeps reading and changing the original
 * materials, and leaving potato graphics needs no clean-up.
 */
export class CheapMaterials {
  private readonly cheap = new WeakMap<THREE.Material, THREE.MeshLambertMaterial>();
  private readonly meshes: THREE.Mesh[] = [];
  private readonly originals: THREE.Material[] = [];

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    scene.traverseVisible(this.swap);
    try {
      renderer.render(scene, camera);
    } finally {
      for (let i = 0; i < this.meshes.length; i += 1) {
        this.meshes[i].material = this.originals[i];
      }
      this.meshes.length = 0;
      this.originals.length = 0;
    }
  }

  private readonly swap = (obj: THREE.Object3D): void => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) {
      return;
    }
    const source = mesh.material as THREE.MeshStandardMaterial;
    if (!source.isMeshStandardMaterial) {
      return;
    }
    this.meshes.push(mesh);
    this.originals.push(source);
    mesh.material = this.cheapVersion(source);
  };

  private cheapVersion(source: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial {
    let out = this.cheap.get(source);
    if (!out) {
      const made = new THREE.MeshLambertMaterial();
      // Shared objects: a colour or glow changed on the original shows at once.
      made.color = source.color;
      made.emissive = source.emissive;
      this.cheap.set(source, made);
      source.addEventListener('dispose', () => made.dispose());
      out = made;
    }
    // Anything here that changes the shader (a texture appearing, alpha test, sides) needs a rebuild.
    if (
      !out.map !== !source.map ||
      !out.emissiveMap !== !source.emissiveMap ||
      !out.alphaMap !== !source.alphaMap ||
      out.alphaTest > 0 !== source.alphaTest > 0 ||
      out.transparent !== source.transparent ||
      out.side !== source.side ||
      out.vertexColors !== source.vertexColors ||
      out.fog !== source.fog
    ) {
      out.needsUpdate = true;
    }
    // Water and lava keep flowing: their pictures are mixed in the shader (world/FlowingSurfaces).
    if (source.userData.flow && out.onBeforeCompile !== source.onBeforeCompile) {
      out.onBeforeCompile = source.onBeforeCompile;
      out.customProgramCacheKey = source.customProgramCacheKey;
      out.needsUpdate = true;
    }
    out.map = source.map;
    out.emissiveMap = source.emissiveMap;
    out.alphaMap = source.alphaMap;
    out.alphaTest = source.alphaTest;
    out.transparent = source.transparent;
    out.side = source.side;
    out.vertexColors = source.vertexColors;
    out.fog = source.fog;
    out.emissiveIntensity = source.emissiveIntensity;
    out.opacity = source.opacity;
    out.visible = source.visible;
    out.depthWrite = source.depthWrite;
    out.depthTest = source.depthTest;
    out.blending = source.blending;
    out.polygonOffset = source.polygonOffset;
    out.polygonOffsetFactor = source.polygonOffsetFactor;
    out.polygonOffsetUnits = source.polygonOffsetUnits;
    return out;
  }
}
