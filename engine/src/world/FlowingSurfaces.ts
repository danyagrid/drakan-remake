import * as THREE from 'three';
import type { IAssetProvider } from '../assets/IAssetProvider';
import { placeUniforms } from '../render/SurfaceLight';

/** What the exporter writes into a water or lava material (`extras.flow`, class 0x72 "Blended Material"). */
interface Flow {
  first: string;
  second: string;
  speed: [number, number];
}

/**
 * Water, lava and poison as the original makes them (dragon.rfl 0x100258b0): for every picture it draws the surface's texture anew
 * from two others. The first slides sideways, the second slides along and is added to it, colour and opacity alike. The picture
 * the material itself carries is only a stand-in and is never seen there.
 */
export class FlowingSurfaces {
  private readonly time = { value: 0 };
  private readonly pictures = new Map<string, Promise<THREE.Texture | null>>();
  private readonly done = new WeakSet<THREE.Material>();

  constructor(private readonly assets: IAssetProvider) {}

  update(seconds: number): void {
    this.time.value = seconds;
  }

  /** Sets every such material under `root` flowing. -> whether there was one. */
  async apply(root: THREE.Object3D): Promise<boolean> {
    const found = new Set<THREE.MeshStandardMaterial>();
    root.traverse((o) => {
      const own = (o as THREE.Mesh).material;
      if (!own) return;
      for (const m of Array.isArray(own) ? own : [own]) {
        if (!m.userData.flow) continue;
        found.add(m as THREE.MeshStandardMaterial);
        o.castShadow = false;
      }
    });
    await Promise.all([...found].map((m) => this.flow(m)));
    return found.size > 0;
  }

  private async flow(m: THREE.MeshStandardMaterial): Promise<void> {
    if (this.done.has(m) || !m.map) return;
    const { first, second, speed } = m.userData.flow as Flow;
    const [a, b] = await Promise.all([this.picture(first), this.picture(second)]);
    if (!a || !b || this.done.has(m)) return;
    this.done.add(m);
    const uniforms = {
      uFlowFirst: { value: a },
      uFlowSecond: { value: b },
      uFlowSpeed: { value: new THREE.Vector2(speed[0], speed[1]) },
      uFlowTime: this.time,
    };
    if (m.transparent) m.depthWrite = false;
    m.onBeforeCompile = (shader) => {
      placeUniforms(shader);
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_pars_fragment>', /* glsl */ `#include <map_pars_fragment>
          uniform sampler2D uFlowFirst;
          uniform sampler2D uFlowSecond;
          uniform vec2 uFlowSpeed;
          uniform float uFlowTime;`)
        // (added as the original adds them: the numbers of the pictures, before they become light)
        .replace('#include <map_fragment>', /* glsl */ `
          vec4 flowed = min( texture2D( uFlowFirst, vMapUv - vec2( fract( uFlowSpeed.x * uFlowTime ), 0.0 ) )
            + texture2D( uFlowSecond, vMapUv - vec2( 0.0, fract( uFlowSpeed.y * uFlowTime ) ) ), vec4( 1.0 ) );
          diffuseColor *= sRGBTransferEOTF( flowed );`);
    };
    m.customProgramCacheKey = () => 'flowing';
    m.needsUpdate = true;
  }

  private picture(path: string): Promise<THREE.Texture | null> {
    let wait = this.pictures.get(path);
    if (!wait) this.pictures.set(path, (wait = this.load(path)));
    return wait;
  }

  private async load(path: string): Promise<THREE.Texture | null> {
    const url = await this.assets.resolveUrl(path);
    if (!url) return null;
    try {
      const blob = await (await fetch(url)).blob(); // (a blob also works in builds that carry the bundle inside the page)
      const local = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: 'image/png' }));
      const t = await new THREE.TextureLoader().loadAsync(local);
      URL.revokeObjectURL(local);
      t.flipY = false; // the way the level's own pictures lie
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    } catch {
      return null;
    }
  }

  dispose(): void {
    for (const wait of this.pictures.values()) void wait.then((t) => t?.dispose());
    this.pictures.clear();
  }
}
