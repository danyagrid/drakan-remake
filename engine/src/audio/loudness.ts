/**
 * How loud the original plays a sound (drakan.exe 0x00430060; scenes 0x0042ce90). Everything is in hundredths of a decibel and adds up:
 * the sound record's own Volume, a scene's extra, 2 dB off for every further 6 % of the sound's range, and a fade over the last tenth.
 * The range is the record's Dropoff in level units (1 LU = 4 m); beyond it there is nothing. The listener is the camera.
 */
export interface SoundRecord { volume?: number; dropoff?: number; seconds?: number }

const M_PER_LU = 4;
const NEAR_SHARE = 0.06;
const FAR_SHARE = 0.9;
const SILENT = -5000;

export function loudness(record: SoundRecord | undefined, distance = 0, extra = 0): number {
  let mb = (record?.volume ?? 0) + extra;
  const range = (record?.dropoff ?? 0) * M_PER_LU;
  if (distance > 0 && range > 0) {
    if (distance >= range) return 0;
    const near = range * NEAR_SHARE;
    if (distance > near) mb -= (200 * (distance - near)) / near;
    if (distance > range * FAR_SHARE) mb += 2000 * Math.log10(Math.max(1e-5, 1 - (distance - range * FAR_SHARE) / (range * (1 - FAR_SHARE))));
    if (mb <= SILENT) return 0;
  }
  return mb <= -10000 ? 0 : Math.min(1, 10 ** (mb / 2000));
}

/** A scene's volume (0..1 in the bundle, 0..10000 on the disc) as hundredths of a decibel below full. */
export function sceneLoudness(volume: number): number {
  return Math.round(volume * 10000) - 10000;
}

/** From here on (m) a sound beside the camera is as far to one side as it gets: 2^25 square world units. */
const FULL_SIDE_M2 = 2 ** 25 / 512 ** 2;

/**
 * How far to one side a sound is heard (drakan.exe 0x00430060): hundredths of a decibel taken off the ear that is turned away, > 0 for a sound on
 * the right. The square of "how much to the right" x 20 dB; nearer than 11.3 m it weakens with the square of the distance.
 */
export function sideways(dx: number, dy: number, dz: number, right: Readonly<{ x: number; y: number; z: number }>): number {
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 < 1e-9) return 0;
  let x = (dx * right.x + dy * right.y + dz * right.z) / Math.sqrt(d2);
  if (d2 < FULL_SIDE_M2) x *= d2 / FULL_SIDE_M2;
  return Math.sign(x) * 2000 * x * x;
}
