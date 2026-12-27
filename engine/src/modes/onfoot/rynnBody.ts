/** Rynn's collision body in metres, shared by OnFootMode and the headless collision course. */
export const CAPSULE_RADIUS = 0.35;
/**
 * Rynn's own height: her bind-pose mesh is 1.653 m from feet to top (original model, read 22 Dec 2026). The original
 * collides with spheres on her body, so nothing taller; 1.75 (an estimate) caught her head on the Ruined Village
 * cellar ceiling over the tavern stairs (1.72 m clearance), which blocked the way to the cellar.
 */
export const CAPSULE_HEIGHT = 1.65;
/**
 * Highest step she gets onto (was 0.52, an estimate). Original (dragon.rfl 0x100046e0): a walkable polygon within her
 * foot sphere's radius (82 wu) + 155 wu of its centre becomes her ground; standing, that centre is 16.5 wu above
 * the ground (her model, less the 23.6 wu she is set lower). 253.5 wu at 512 wu per metre.
 */
export const MAX_STEP_HEIGHT = 0.495;
/**
 * How high she reaches crouched and through a roll. The original bumps with balls that hang on her joints (record 0x0208 of her model), so her body is as
 * low as her pose: their highest point above her feet, in metres, read from her model and clips (27 Dec 2026). The crouched way in to the spiders' nest
 * of Wartok Canyons is 1.1 to 1.25 m high. A roll: nine points, evenly from its first to its last picture.
 */
export const CROUCHED_HEIGHT = 1.18;
export const TO_CROUCH_S = 0.275;
export const ROLL_HEIGHTS: Record<string, readonly number[]> = {
  dodge: [1.11, 0.73, 0.63, 0.71, 0.8, 0.98, 1.02, 1.22, 1.17],
  tumble_back: [1.22, 1.1, 0.99, 0.59, 1.01, 0.62, 0.69, 1.04, 1.16],
  tumble_l: [1.17, 0.8, 0.57, 0.32, 0.65, 0.78, 0.91, 1.13, 1.16],
  tumble_r: [1.12, 0.89, 0.77, 0.7, 0.34, 0.59, 0.83, 1.17, 1.16],
};
/** Our body is one upright capsule: it cannot be lower than it is wide. */
export const LOWEST_HEIGHT = 2 * CAPSULE_RADIUS + 0.02;
