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
