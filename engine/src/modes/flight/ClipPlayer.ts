import * as THREE from 'three';

/** Plays one named clip at a time with cross-fades. */
export class ClipPlayer {
  public current = '';
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();

  constructor(root: THREE.Object3D, clips: readonly THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const clip of clips) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
  }

  duration(name: string): number {
    return this.actions.get(name)?.getClip().duration ?? 0;
  }

  /** Returns false when the model has no such clip; the running clip then goes on. */
  play(name: string, fade = 0.25, once = false, speed = 1): boolean {
    const next = this.actions.get(name);
    if (!next) {
      return false;
    }
    next.timeScale = speed;
    if (this.current === name) {
      return true;
    }
    const last = this.actions.get(this.current);
    next.reset();
    next.setEffectiveWeight(1);
    next.setEffectiveTimeScale(speed);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.play();
    if (last && fade > 0) {
      // The original blends from the pose last shown: the clip that gives way stands still (drakan.exe 0x004167d0).
      last.paused = true;
      next.crossFadeFrom(last, fade, false);
    } else {
      last?.stop();
    }
    this.current = name;
    return true;
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.stopAllAction();
  }
}
