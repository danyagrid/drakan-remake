import * as THREE from 'three';

/**
 * How a sprite stands: 0 facing the camera, 1 stretched along an axis (rain, lightning), 2 lying flat. 3 and 4 are the original's sparks (class
 * 0x86, dragon.rfl 0x100a94e0), stretched too: 3 has the picture's top at the inner end; 4 ("UV Rotation") lies on its side, its left edge there.
 */
export type SpriteMode = 0 | 1 | 2 | 3 | 4;

const VERTEX = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iShape; // width, height, turn, frame
attribute vec4 iColor;
attribute vec4 iAxis;  // axis xyz, mode
uniform float frames;
varying vec2 vUv2;
varying vec4 vColor2;
#include <fog_pars_vertex>
void main() {
  vec2 face = iAxis.w > 3.5 ? vec2(position.y + 0.5, uv.x) : iAxis.w > 2.5 ? vec2(uv.x, 1.0 - uv.y) : uv;
  vUv2 = vec2((face.x + floor(iShape.w)) / frames, face.y);
  vColor2 = iColor;
  vec4 mvPosition;
  if (iAxis.w > 1.5 && iAxis.w < 2.5) {
    float c = cos(iShape.z), s = sin(iShape.z);
    vec2 p = vec2(position.x * iShape.x, position.y * iShape.y);
    mvPosition = viewMatrix * vec4(iPos + vec3(c * p.x - s * p.y, 0.0, s * p.x + c * p.y), 1.0);
  } else if (iAxis.w > 0.5) {
    vec3 at = iPos + iAxis.xyz * (position.y + 0.5);
    vec3 side = cross(iAxis.xyz, cameraPosition - at);
    side = side / max(1e-5, length(side));
    mvPosition = viewMatrix * vec4(at + side * position.x * iShape.x, 1.0);
  } else {
    float c = cos(iShape.z), s = sin(iShape.z);
    vec2 p = vec2(position.x * iShape.x, position.y * iShape.y);
    mvPosition = viewMatrix * vec4(iPos, 1.0);
    mvPosition.xy += vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D map;
uniform float glow;
varying vec2 vUv2;
varying vec4 vColor2;
#include <fog_pars_fragment>
void main() {
  gl_FragColor = texture2D(map, vUv2) * vColor2;
  if (gl_FragColor.a < 0.01) discard;
  #include <colorspace_fragment>
  #ifdef USE_FOG
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    // Light added to the picture fades out in the fog; a solid sprite takes the fog's colour.
    gl_FragColor.rgb = glow > 0.5 ? gl_FragColor.rgb * (1.0 - fogFactor) : mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif
}`;

/** All sprites that share one picture strip, drawn with a single call. Filled anew every frame. */
export class SpriteBatch {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly shape: THREE.InstancedBufferAttribute;
  private readonly color: THREE.InstancedBufferAttribute;
  private readonly axis: THREE.InstancedBufferAttribute;
  private count = 0;

  constructor(readonly texture: THREE.Texture, readonly frames: number, additive: boolean, private readonly capacity: number) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('uv', quad.getAttribute('uv'));
    const make = (n: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.pos = make(3);
    this.shape = make(4);
    this.color = make(4);
    this.axis = make(4);
    this.geometry.setAttribute('iPos', this.pos);
    this.geometry.setAttribute('iShape', this.shape);
    this.geometry.setAttribute('iColor', this.color);
    this.geometry.setAttribute('iAxis', this.axis);
    this.geometry.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, frames: { value: frames }, glow: { value: additive ? 1 : 0 } }]),
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    material.uniforms.map.value = texture;
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
  }

  begin(): void {
    this.count = 0;
  }

  add(x: number, y: number, z: number, w: number, h: number, turn: number, frame: number, r: number, g: number, b: number, a: number,
    mode: SpriteMode = 0, ax = 0, ay = 0, az = 0): void {
    const i = this.count;
    if (i >= this.capacity) return;
    this.count += 1;
    this.pos.setXYZ(i, x, y, z);
    this.shape.setXYZW(i, w, h, turn, frame);
    this.color.setXYZW(i, r, g, b, a);
    this.axis.setXYZW(i, ax, ay, az, mode);
  }

  end(): void {
    this.mesh.visible = this.count > 0;
    this.geometry.instanceCount = this.count;
    if (!this.count) return;
    for (const a of [this.pos, this.shape, this.color, this.axis]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.ShaderMaterial).dispose();
  }
}
