/**
 * Ladders: the invisible climbing strips of the original levels (class 0x0F), exported as level.extras.ladders.
 * Each strip is a vertical rectangle laid over a ladder of the level geometry; Rynn climbs it from either face.
 */

export interface LadderDef {
  /** Middle of the strip's lower edge, metres. */
  bottom: [number, number, number];
  height: number;
  width: number;
  /** Horizontal unit normal of the strip. */
  normal: [number, number, number];
}

/** Where Rynn's feet are on a ladder: how far up, along it, and on which face. */
export interface LadderContact {
  ladder: LadderDef;
  /** Height of the feet above the bottom of the strip. */
  up: number;
  /** +1 or -1: the face she is on (sign along the normal). */
  side: number;
}

/** Distance from the strip at which she hangs on it (her body is in front of the rungs). */
export const LADDER_HANG_DISTANCE = 0.42;
/** How near she must be to grab it. */
const GRAB_DISTANCE = 0.85;
const GRAB_EXTRA_WIDTH = 0.3;

export function parseLadders(value: unknown): LadderDef[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const vec = (v: unknown): v is [number, number, number] =>
    Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
  return value.filter(
    (l): l is LadderDef =>
      !!l && vec(l.bottom) && vec(l.normal) && typeof l.height === 'number' && l.height > 0 && typeof l.width === 'number',
  );
}

/**
 * The ladder Rynn can grab at these feet, if she moves towards it (moveX/moveZ: her wished direction, unit or 0).
 * While falling (wantsGrab false is not needed) she also catches a ladder she drops past.
 */
export function findLadder(
  ladders: readonly LadderDef[],
  x: number,
  y: number,
  z: number,
  moveX: number,
  moveZ: number,
  falling: boolean,
): LadderContact | null {
  for (const ladder of ladders) {
    const [bx, by, bz] = ladder.bottom;
    const [nx, , nz] = ladder.normal;
    const dx = x - bx;
    const dz = z - bz;
    const across = dx * nx + dz * nz; // signed distance from the strip
    const along = dx * nz - dz * nx; // sideways along the rungs
    const up = y - by;
    if (Math.abs(across) > GRAB_DISTANCE || Math.abs(along) > ladder.width / 2 + GRAB_EXTRA_WIDTH) {
      continue;
    }
    if (up < -0.6 || up > ladder.height - 0.2) {
      continue;
    }
    const side = across >= 0 ? 1 : -1;
    const towards = -(moveX * nx + moveZ * nz) * side; // > 0: moving at the strip
    // Walking at it within about 78 degrees grabs it: players rarely line up exactly with the rungs.
    if (towards > 0.2 || (falling && up > 0.3)) {
      return { ladder, up: Math.max(0, up), side };
    }
  }
  return null;
}
