import type * as THREE from 'three';

export type Vec3Tuple = [number, number, number];
export type BoundsTuple = [Vec3Tuple, Vec3Tuple];

export interface VerifiedNumber {
  value: number;
  verified: boolean;
}

export interface LevelStats {
  triangles: number;
  entities: number;
  bboxMin: Vec3Tuple;
  bboxMax: Vec3Tuple;
}

export interface ManifestFallbacks {
  animations: string;
  cutscenes: string;
}

export interface ManifestData {
  contractVersion: string;
  exportVersion: number;
  defaultLevel: string;
  levels: string[];
  fallbacks: ManifestFallbacks;
  stats: Record<string, LevelStats>;
  files: string[];
  extras?: { itemModels?: Record<string, string>; [key: string]: unknown };
}

/** How one of Rynn's moves carries her (m, model axes: x right, z behind her), from the clip's own root. */
export interface MoveData {
  seconds: number;
  x: number;
  y: number;
  z: number;
  /** Turn over the whole move (rad, + to her left). */
  turn: number;
  /** [seconds, x, y, z], when the way is a curve. */
  path?: [number, number, number, number][];
}

export interface PlayerBalance {
  /** By clip name; missing in older bundles (the moves are then left out). */
  moves?: Record<string, MoveData>;
  maxHp: VerifiedNumber;
  walkSpeed: VerifiedNumber;
  runSpeed: VerifiedNumber;
  /** The fastest moment of a stroke (m/s); on her back the second. */
  swimSpeed: VerifiedNumber;
  swimBackSpeed?: VerifiedNumber;
  oxygenSeconds: VerifiedNumber;
  dodgeSpeed: VerifiedNumber;
  /** Length of the roll: the original roll clip's own length (s). */
  dodgeDuration?: VerifiedNumber;
  dodgeCooldown: VerifiedNumber;
  /** Original controls (Rynn's class): backward and sideways speeds (m/s), forward / sideways accelerations (m/s^2). */
  walkBackSpeed?: VerifiedNumber;
  strafeSpeed?: VerifiedNumber;
  throttleAccel?: VerifiedNumber;
  throttleDecel?: VerifiedNumber;
  sideAccel?: VerifiedNumber;
  jumpVelocity: VerifiedNumber;
  gravity: VerifiedNumber;
  blockDamageReduction?: VerifiedNumber;
  fallDamageSpeed?: VerifiedNumber;
  fallDeathSpeed?: VerifiedNumber;
  /** On-foot camera: metres behind and above Rynn (original "Camera Horz/Vert Distance"). */
  cameraDistance?: VerifiedNumber;
  cameraHeight?: VerifiedNumber;
}

export interface FlightBalance {
  cruiseSpeed: VerifiedNumber;
  boostSpeed: VerifiedNumber;
  turnRateDeg: VerifiedNumber;
  hoverClimbSpeed: VerifiedNumber;
  breathDamage: VerifiedNumber;
  breathCooldown: VerifiedNumber;
}

export interface WeaponBalance {
  damage: VerifiedNumber;
  range: VerifiedNumber;
  attackCooldown: VerifiedNumber;
  arcDeg: VerifiedNumber;
  verticalReachLow: VerifiedNumber;
  /** F4: the class's Initial / Total Durability Points; a weapon without them never wears out (Atimar Blade). */
  durability?: VerifiedNumber;
  durabilityMax?: VerifiedNumber;
  /** F4: Chance Of Causing Heavy Hit (%); exported, its reaction needs the named-clip call (C3). */
  heavyHitPct?: VerifiedNumber;
}

export interface EnemyBalance {
  maxHp: VerifiedNumber;
  damage: VerifiedNumber;
  moveSpeed: VerifiedNumber;
  attackRange: VerifiedNumber;
  attackCooldown: VerifiedNumber;
  /** Class "Attack Speed Perturbation" (0-1): each delay between swings varies by up to this share (use inferred, A2). */
  attackCooldownJitter?: VerifiedNumber;
  aggroRadius: VerifiedNumber;
  /** m/s², the class's "Acceleration (lu/s^2)" x 4 m (optional: older exports lack it). */
  acceleration?: VerifiedNumber;
  friendlyFire?: boolean;
}

export interface BalanceData {
  player: PlayerBalance;
  flight: FlightBalance;
  weapons: Record<string, WeaponBalance>;
  enemies: Record<string, EnemyBalance>;
  notes: string[];
}

export type ControlModeId = 'on_foot' | 'flight';

export interface LevelLighting {
  timeOfDay: 'night' | 'day';
  ambientColor: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  /** Fog from the level's own properties; the light then comes from its layers. */
  fogVerified?: boolean;
}

export interface LevelIntro {
  video: string | null;
  cutscene: string | null;
  /** The original opening scene with actors (levels/<id>/cutscenes/<scene>.json); starts the story of the level. */
  scene?: string;
}

export interface ChunkDef {
  id: string;
  mesh: string;
  collision: boolean;
  bounds: BoundsTuple;
}

export interface SpawnTransform {
  position: Vec3Tuple;
  rotationY: number;
}

export interface LevelSpawns {
  player: SpawnTransform;
  arokh: SpawnTransform | null;
}

export interface WaterVolumeDef {
  id: string;
  bounds: BoundsTuple;
  surfaceY: number;
  /** Optional, one terrain cell: surface heights at corners a (min x, min z), b (max x), c (max z), d (both max). */
  corners?: [number, number, number, number];
  /** Cell diagonal: 'ad' (triangles a-c-d and a-d-b) or 'bc' (a-c-b and b-c-d), as the terrain mesh. */
  diagonal?: 'ad' | 'bc';
  /** Which triangles hold water: bit 1 the first, bit 2 the second (the other is a hole in the water layer). */
  triangles?: number;
  /** The original never draws this surface: she swims in it, but there is nothing to see. */
  unseen?: boolean;
}

export type EntityType =
  | 'enemy_spider'
  | 'enemy_scavenger'
  | 'enemy_wartok'
  | 'pickup_weapon'
  | 'pickup_potion'
  | 'pickup_key'
  | 'pickup_armor'
  | 'pickup_item'
  | 'lever'
  | 'door'
  | 'trigger'
  | 'prop_static'
  | 'prop_destructible'
  | 'light_torch'
  | 'mount_arokh'
  | 'enemy_ballista'
  | 'enemy_dragon'
  | 'enemy_boss'
  | 'zone_portal'
  | 'checkpoint';

export interface EntityDef {
  id: string;
  type: EntityType;
  className?: string;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: Vec3Tuple;
  model: string | null;
  params: Record<string, unknown>;
}

export interface CoverDef {
  at: Vec3Tuple;
  radius: number;
  box: number[];
  entity?: string;
}

export interface LevelData {
  id: string;
  displayName: string;
  modesAllowed: ControlModeId[];
  lighting: LevelLighting;
  intro?: LevelIntro;
  chunks: ChunkDef[];
  spawns: LevelSpawns;
  waterVolumes: WaterVolumeDef[];
  entities: EntityDef[];
  /** Optional: things big enough to hide behind: middle, radius, box (corner and three edges), and the entity it is, if any. */
  covers?: CoverDef[];
  /** Pipeline extras; ladders: climbing strips (see gameplay/Ladders.ts). */
  extras?: { ladders?: unknown; [key: string]: unknown };
  /** Optional: the level's own physics (original Level Properties "Gravity (wu/s^2)", in m/s^2). */
  physics?: { gravity?: VerifiedNumber; /** World height (m) over which Arokh does not fly. */ flightCeiling?: VerifiedNumber };
}

export interface CutsceneKeyframe {
  time: number;
  position: Vec3Tuple;
  lookAt: Vec3Tuple;
  fov: number;
}

export interface CutsceneData {
  id: string;
  duration: number;
  skippable: boolean;
  keyframes: CutsceneKeyframe[];
}

export type QualityPreset = 'potato' | 'low' | 'medium' | 'high' | 'ultra';

export type AssetSourceMode = 'REAL EXPORT' | 'MOCK MODE';

export interface AssetSourceInfo {
  mode: AssetSourceMode;
  exportVersion: number;
  contractVersion: string;
  label: string;
}

export type PlayerLocomotionState =
  | 'ground'
  | 'air'
  | 'dodge'
  | 'swim_surface'
  | 'swim_underwater';

export interface ModeTransferState {
  position: THREE.Vector3;
  yaw: number;
}

export interface ModeDebugInfo {
  modeId: ControlModeId;
  locomotionState: PlayerLocomotionState;
  grounded: boolean;
  inWater: boolean;
  submerged: boolean;
  x: number;
  y: number;
  z: number;
  oxygen: number;
  maxOxygen: number;
  speed: number;
}

export interface WaterQueryResult {
  inWater: boolean;
  submerged: boolean;
  surfaceY: number;
  bottomY: number;
  volumeId: string;
}

export interface RaycastHit {
  hit: boolean;
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  /** Surface name of the hit triangle ("grass", "rock"...), '' when the world has none. */
  surface?: string;
}

export interface TorchLightSpec {
  id: string;
  position: Vec3Tuple;
  color: string;
  intensity: number;
  distance: number;
  flicker: boolean;
  /** Optional: it goes from full to dark in this many seconds, and back in as many. */
  pulse?: number;
  /** Optional: false = placed hidden (a visibility toggler lights it later). */
  enabled?: boolean;
}

export interface InteractPromptState {
  visible: boolean;
  key: string;
  text: string;
  targetId: string;
}

export type PotionKind = 'red' | 'blue';

export interface KeyItem {
  id: string;
  label: string;
}

/** Counted things with a power of their own (classes 0x27, 0x59, 0x5B). */
export type ItemKind = 'arrows' | 'magic_potion' | 'crystal';

export interface ItemStack {
  id: string;
  kind: ItemKind;
  label: string;
  count: number;
}

export interface InventorySlot {
  kind: 'weapon' | 'potion' | 'key' | 'armor' | ItemKind;
  id: string;
  label: string;
  count: number;
  equipped: boolean;
}

export interface InventorySnapshot {
  equippedWeaponId: string | null;
  equippedWeaponLabel: string;
  ownedWeapons: readonly string[];
  redPotions: number;
  bluePotions: number;
  armorValue: number;
  keys: readonly KeyItem[];
  items: readonly ItemStack[];
  /** The arrows for the bow and the crystal or potion the "use item" key takes. */
  selectedArrows: string | null;
  selectedItem: string | null;
  slots: readonly InventorySlot[];
}

export interface ObjectiveItem {
  id: string;
  label: string;
  completed: boolean;
  current?: number;
  target?: number;
}

export interface DestructibleDropSpec {
  type: EntityType;
  params?: Record<string, unknown>;
  chance?: number;
}

export type EnemyVariant = 'leather' | 'plate';
