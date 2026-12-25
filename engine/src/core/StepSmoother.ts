import * as THREE from 'three';

/** Further than this in one game step (m) is a teleport: shown at once, not as a slide. */
const SNAP_DISTANCE = 1.5;

interface Placement {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

interface Tracked {
  object: THREE.Object3D;
  before: Placement; // where the last game step started
  actual: Placement; // where the game has it
  euler: THREE.Euler; // `actual` as the game wrote it (it reads some angles back)
  shown: Placement; // the in-between place drawn last
  smoothed: boolean; // the object currently holds `shown`
}

const same = (o: THREE.Object3D, p: Placement): boolean => o.position.equals(p.pos) && o.quaternion.equals(p.quat);

/**
 * The game moves things 60 times a second; the screen draws at its own rate. Rynn, Arokh and the camera were placed in
 * between two steps for each drawn frame, but enemies, dragons, doors, platforms and boulders were not: at 144 Hz a
 * walking enemy stood still in 59 % of the frames (pipeline/tools/scenecheck/posejumps.js), a constant judder.
 * This does it for every spawned object. The game never sees the in-between place: beginStep() puts the real one back.
 * An object that something else moved meanwhile (a scene, a loaded save) is left where that put it.
 */
export class StepSmoother {
  private tracked: Tracked[] = [];
  private source: readonly { root: THREE.Object3D }[] | null = null;
  private sourceCount = -1;

  /** The objects to smooth; call every step, only a changed list costs anything. */
  track(entities: readonly { root: THREE.Object3D }[]): void {
    const n = entities.length;
    // Reloading a level fills the same list with as many new objects: look at its ends too.
    if (entities === this.source && n === this.sourceCount && n === this.tracked.length &&
      (n === 0 || (entities[0].root === this.tracked[0].object && entities[n - 1].root === this.tracked[n - 1].object))) return;
    for (const t of this.tracked) this.settle(t);
    const known = new Map(this.tracked.map((t) => [t.object, t]));
    const place = (o: THREE.Object3D): Placement => ({ pos: o.position.clone(), quat: o.quaternion.clone() });
    this.tracked = entities.map(({ root }) => known.get(root) ?? {
      object: root, before: place(root), actual: place(root), euler: root.rotation.clone(), shown: place(root), smoothed: false,
    });
    this.source = entities;
    this.sourceCount = entities.length;
  }

  beginStep(): void {
    for (const t of this.tracked) {
      this.settle(t);
      t.before.pos.copy(t.object.position);
      t.before.quat.copy(t.object.quaternion);
    }
  }

  /** Before drawing: `alpha` 0..1 is how far the time has gone from the last step's start to its end. */
  apply(alpha: number): void {
    for (const t of this.tracked) {
      this.settle(t);
      const o = t.object;
      if (same(o, t.before)) continue;
      // `cut`: its model was put elsewhere together with a new pose (a spider turning over): no in-between.
      if (o.userData.cut || o.position.distanceToSquared(t.before.pos) > SNAP_DISTANCE * SNAP_DISTANCE) {
        o.userData.cut = false;
        t.before.pos.copy(o.position);
        t.before.quat.copy(o.quaternion);
        continue;
      }
      t.actual.pos.copy(o.position);
      t.actual.quat.copy(o.quaternion);
      t.euler.copy(o.rotation);
      o.position.lerpVectors(t.before.pos, t.actual.pos, alpha);
      o.quaternion.slerpQuaternions(t.before.quat, t.actual.quat, alpha);
      if (!o.matrixAutoUpdate) o.updateMatrix();
      t.shown.pos.copy(o.position);
      t.shown.quat.copy(o.quaternion);
      t.smoothed = true;
    }
  }

  clear(): void {
    for (const t of this.tracked) this.settle(t);
    this.tracked = [];
    this.source = null;
    this.sourceCount = -1;
  }

  private settle(t: Tracked): void {
    if (!t.smoothed) return;
    t.smoothed = false;
    if (!same(t.object, t.shown)) return; // moved by something else since: that place counts
    t.object.position.copy(t.actual.pos);
    t.object.rotation.copy(t.euler);
    if (!t.object.matrixAutoUpdate) t.object.updateMatrix();
  }
}
