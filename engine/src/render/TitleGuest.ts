/**
 * Who sits on the branch in the title scene ("Intro 3"): the original's owl, or Geralt, the owner's white rabbit (owner, 25 Dec 2026: "instead an owl
 * sitting on the branch you can make a 3d model of this cutie and write: Geralt Pictures Presents ... but make it configurable"). Built here from
 * code after the owner's photo: long white fur, big cheeks, dark grey ears, dark eyes, a pale pink nose, long whiskers. The photo itself is not in the project.
 * The other Geralt (GeraltBunny.ts, with two swords) can sit there too (owner: "you can take existing geralt bunny"); his file is unchanged.
 */
import * as THREE from 'three';
import { createGeraltBunny } from './GeraltBunny';

/** Metres, y up, he looks along +z and sits on y = 0. */
type V3 = readonly [number, number, number];

const WHITE = new THREE.Color('#f7f5f2'), SHADE = new THREE.Color('#b9b5b4'), EAR = new THREE.Color('#5a5254'), PINK = new THREE.Color('#dba9a8');

/** Always the same rabbit: a small random row with a fixed start. */
function dice(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

class Fur {
  private readonly points: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly rnd = dice(20261225);
  /** Places without long hair (his eyes). */
  readonly bare: THREE.Vector3[] = [];

  private corner(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color): void {
    this.points.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
    this.colors.push(c.r, c.g, c.b);
  }

  /** A rounded part with hair on it. `lie` is where the hair is combed to, `paint` the colour of a place on it (unit sphere). */
  part(at: V3, radius: V3, hairs: number, length: number, lie: V3 = [0, -0.5, -0.4], turn: V3 = [0, 0, 0], paint: (u: THREE.Vector3) => THREE.Color = () => WHITE): void {
    const centre = new THREE.Vector3(...at), size = new THREE.Vector3(...radius), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), comb = new THREE.Vector3(...lie);
    const spot = (u: THREE.Vector3): THREE.Vector3 => u.clone().multiply(size).applyQuaternion(q).add(centre);
    const out = (u: THREE.Vector3): THREE.Vector3 => u.clone().divide(size).applyQuaternion(q).normalize();
    // The skin under the hair.
    const ball = new THREE.IcosahedronGeometry(1, 3).getAttribute('position');
    for (let i = 0; i < ball.count; i += 1) {
      const u = new THREE.Vector3().fromBufferAttribute(ball, i);
      this.corner(spot(u), out(u), paint(u).clone().lerp(SHADE, 0.12));
    }
    const side = new THREE.Vector3(), r = this.rnd;
    for (let i = 0; i < hairs; i += 1) {
      const z = 1 - (2 * (i + 0.5)) / hairs, a = i * 2.39996, w = Math.sqrt(1 - z * z);
      const u = new THREE.Vector3(w * Math.cos(a), z, w * Math.sin(a)), n = out(u), root = spot(u.clone().multiplyScalar(0.97));
      const dir = n.clone().add(comb).add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.55)).normalize();
      if (this.bare.some((b) => b.distanceTo(root) < 0.026)) continue; // short hair round the eyes
      const long = length * (0.65 + r() * 0.7), thick = long * 0.13 + 0.0016;
      side.crossVectors(dir, n);
      if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
      side.normalize().multiplyScalar(thick);
      const colour = paint(u), dark = colour.clone().lerp(SHADE, 0.35), light = colour.clone().lerp(WHITE, 0.25), tip = root.clone().addScaledVector(dir, long);
      this.corner(root.clone().add(side), n, dark);
      this.corner(root.clone().sub(side), n, dark);
      this.corner(tip, n, light);
    }
  }

  mesh(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    return new THREE.Mesh(g, material);
  }
}

export interface TitleGuest {
  root: THREE.Object3D;
  dispose(): void;
}

/** `clock` gives the scene's second: he follows what happens in it (the title comes at 7.5 s and is smashed at 9.84 s). */
export function createTitleRabbit(clock: () => number): TitleGuest {
  const root = new THREE.Group(), trunk = new THREE.Group(), head = new THREE.Group(), nose = new THREE.Group();
  root.name = 'title_rabbit';
  const coat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // Lit by hand, soft and from above, so that white fur stays white under the scene's dim light.
  coat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSoft;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 wn = normalize(mat3(modelMatrix) * normal);\nvSoft = 0.62 + 0.30 * wn.y + 0.14 * wn.x;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSoft;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= clamp(vSoft, 0.34, 1.0);');
  };
  const black = new THREE.MeshBasicMaterial({ color: '#0d0b10' }), shine = new THREE.MeshBasicMaterial({ color: '#ffffff' }), pink = new THREE.MeshBasicMaterial({ color: PINK });
  const whisker = new THREE.LineBasicMaterial({ color: '#e9e7e6', transparent: true, opacity: 0.75 });

  const body = new Fur();
  body.part([0, 0.15, -0.05], [0.135, 0.145, 0.185], 2600, 0.055);
  body.part([0, 0.17, 0.075], [0.1, 0.115, 0.075], 1300, 0.06, [0, -0.8, 0.25]);
  for (const s of [-1, 1]) {
    body.part([s * 0.1, 0.085, -0.07], [0.06, 0.085, 0.1], 700, 0.04);
    body.part([s * 0.048, 0.022, 0.115], [0.03, 0.022, 0.05], 260, 0.018, [0, -0.2, 0.6]);
  }
  body.part([0, 0.1, -0.245], [0.05, 0.05, 0.045], 500, 0.045, [0, 0.2, -0.6]);
  trunk.add(body.mesh(coat));

  const face = new Fur();
  for (const s of [-1, 1]) face.bare.push(new THREE.Vector3(s * 0.084, 0.02, 0.054));
  face.part([0, 0, 0], [0.088, 0.084, 0.098], 1700, 0.03, [0, 0.1, -0.9]);
  face.part([0, -0.026, 0.082], [0.05, 0.043, 0.047], 900, 0.013, [0, -0.1, -0.7], [0, 0, 0], (u) => (u.z > 0.75 && u.y > -0.1 && u.y < 0.55 && Math.abs(u.x) < 0.4 ? WHITE.clone().lerp(PINK, 0.4) : WHITE));
  for (const s of [-1, 1]) face.part([s * 0.066, -0.038, 0.026], [0.05, 0.055, 0.055], 1300, 0.06, [s * 0.75, -0.55, -0.15]);
  face.part([0, 0.075, -0.012], [0.045, 0.02, 0.04], 500, 0.036, [0, 0.5, -0.6]); // the tuft between his ears
  head.add(face.mesh(coat));
  const eyes: THREE.Object3D[] = [];
  const ball = new THREE.SphereGeometry(1, 14, 10);
  for (const s of [-1, 1]) {
    const eye = new THREE.Group(), iris = new THREE.Mesh(ball, black), glint = new THREE.Mesh(ball, shine);
    iris.scale.set(0.013, 0.0185, 0.0185);
    glint.scale.setScalar(0.0042);
    glint.position.set(s * 0.0098, 0.0075, 0.0095);
    eye.add(iris, glint);
    eye.position.set(s * 0.082, 0.02, 0.056);
    eyes.push(eye);
    head.add(eye);
  }
  const tip = new THREE.Mesh(ball, pink);
  tip.scale.set(0.0125, 0.0075, 0.006);
  const line = (points: V3[], material: THREE.LineBasicMaterial): THREE.Line => new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p))), material);
  const mouth = new THREE.LineBasicMaterial({ color: '#6b4a50' });
  nose.add(tip, line([[0, -0.006, 0.004], [0, -0.02, 0.002]], mouth), line([[-0.019, -0.027, -0.008], [0, -0.02, 0.002], [0.019, -0.027, -0.008]], mouth));
  nose.position.set(0, -0.016, 0.131);
  head.add(nose);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i += 1) {
    const y = -0.03 - i * 0.004, far = 0.1 + (i % 3) * 0.018;
    head.add(line([[s * 0.03, y, 0.11], [s * (0.03 + far * 0.6), y - 0.012 - i * 0.004, 0.115], [s * (0.03 + far), y - 0.04 - i * 0.008, 0.1]], whisker));
  }

  const ears = [-1, 1].map((s) => {
    const ear = new THREE.Group(), fur = new Fur();
    // White outside with a grey edge, dark grey inside (his photo).
    fur.part([0, 0.112, 0], [0.034, 0.13, 0.014], 1200, 0.024, [0, 0.5, -0.25], [0, 0, 0], (u) => (u.z > 0.15 && Math.abs(u.x) < 0.72 ? EAR : u.y > 0.55 ? WHITE.clone().lerp(EAR, 0.55) : WHITE));
    ear.add(fur.mesh(coat));
    ear.position.set(s * 0.04, 0.062, -0.022);
    head.add(ear);
    return ear;
  });
  head.position.set(0, 0.315, 0.1);
  trunk.add(head);
  root.add(trunk);

  const near = (t: number, at: number, wide: number): number => Math.max(0, 1 - Math.abs(t - at) / wide);
  const step = (t: number, from: number, to: number): number => THREE.MathUtils.smoothstep(t, from, to);
  const move = (): void => {
    const t = clock(), scared = step(t, 9.8, 9.95) * (1 - step(t, 11.6, 13)), looks = step(t, 7.4, 8.3) * (1 - step(t, 9.8, 9.95));
    trunk.scale.set(1 + 0.008 * Math.sin(t * 5), 1 + 0.012 * Math.sin(t * 5), 1);
    trunk.position.y = 0.05 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 9.84) / 0.3)));
    nose.position.y = -0.016 + 0.0022 * Math.sin(t * 17) * (0.4 + 0.6 * Math.abs(Math.sin(t * 0.9)));
    head.rotation.set(0.03 * Math.sin(t * 1.3) - 0.42 * looks + 0.3 * scared, 0.16 * Math.sin(t * 0.55) * (1 - looks) * (1 - scared), 0.13 * near(t, 3.4, 0.9));
    const blink = Math.max(near(t % 3.7, 1.9, 0.09), near(t, 9.9, 0.1));
    for (const eye of eyes) eye.scale.set(1, 1 - 0.92 * blink, 1);
    ears.forEach((ear, i) => {
      const s = i === 0 ? -1 : 1, twitch = near((t + i * 1.7) % 4.3, 2.2, 0.16);
      ear.rotation.set(-0.12 - 1.25 * scared - 0.18 * twitch, s * 0.35, -s * (0.2 + 0.25 * twitch));
    });
  };
  const heart = trunk.children[0] as THREE.Mesh; // one part that is always drawn carries the movement
  heart.frustumCulled = false;
  heart.onBeforeRender = move;
  move();
  return {
    root,
    dispose() {
      root.removeFromParent();
      root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      for (const m of [coat, black, shine, pink, whisker, mouth]) m.dispose();
    },
  };
}

/** The Geralt of the Easter egg on the same seat; when the title is smashed he hops as when petted. */
export function createArmedRabbit(clock: () => number): TitleGuest {
  const bunny = createGeraltBunny({ rotationY: Math.PI }), root = new THREE.Group(); // he looks along -z, a guest along +z
  root.add(bunny.root);
  let last = clock(), hopped = false;
  let carrier: THREE.Mesh | null = null;
  bunny.root.traverse((o) => { if (!carrier && (o as THREE.Mesh).isMesh) carrier = o as THREE.Mesh; });
  if (carrier) {
    (carrier as THREE.Mesh).frustumCulled = false;
    (carrier as THREE.Mesh).onBeforeRender = () => {
      const t = clock();
      if (!hopped && t >= 9.84) {
        hopped = true;
        bunny.pet();
      }
      if (t !== last) bunny.update(t - last);
      last = t;
    };
  }
  return { root, dispose: () => { bunny.dispose(); root.removeFromParent(); } };
}
