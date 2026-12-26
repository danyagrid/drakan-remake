"""Skeletons and animation clips of skinned models -> glTF skins.

Source rules (measured, see pipeline/FORMAT_NOTES.md section 6):
    key          = offset from the rest pose in model space, 9 rotation values for row vectors + translation in LU
    skin matrix  = parent's skin matrix x own key
    record 0x0208 matrix = model space -> joint space, so its inverse holds the joint's pivot and frame

glTF nodes get translation-only rest transforms at the pivots, so every inverse bind matrix is a plain translation.
"""
import math
import re

# Clip name -> class field, or "=name" for a clip that no field refers to. Engines match these names by substring, so extra clips must avoid the words
# in ENGINE_MATCH_WORDS (checked when this module loads: a crouch "guard" clip once replaced the block, Wave 6).
# States the engine holds for as long as a button is down: a play-once original clip is exported as its last frame.
HOLD_LAST = ("block",)
PLAYER_CLIPS = {
    "idle": "Ready", "walk": "Walk", "run": "Run", "swim": "Swim", "block": "Block",
    "attack_1": "OneHand RM1", "attack_2": "OneHand RH", "attack_3": "OneHand RL",
    "dodge": "Roll Forward", "hit": "=hitrxn_FSL", "death": ("Ground Death", 0),
    "jump": "Jump", "in_air": "In Air", "land": "Landing", "strafe_l": "Strafe Left OneHanded",
    "strafe_r": "Strafe Right OneHanded", "backpedal": "Run Backwards", "tread": "Tread Water", "drown": "Drown",
    # Ready for Gemini's named-clip call (C3); names avoid the engine's matching words (block -> guard).
    "crouch": "Noncombat Crouched", "crouch_combat": "Combat Crouched", "crouch_defend": "Crouched Block",
    "flip_forward": "Flip Forward", "flip_back": "Flip Back", "sheathe": "Sheathe"}
# Not exported: the original's high-fall death clips airdeathstart / airdeathloop / airdeathimpact (no class field
# names them) carry 50 joint tracks, Rynn's skeleton has 33: they were made for another skeleton (Wave 6 check).
ENGINE_MATCH_WORDS = ("idle", "walk", "run", "sprint", "swim", "block", "guard", "attack", "swing", "slash", "dodge", "roll",
                      "hit", "hurt", "stagger", "lunge", "bite", "death", "die", "climb", "fall")
# Keys that are engine states themselves (or named for one on purpose); every other key must avoid the words above.
_STATE_KEYS = {"idle", "walk", "run", "swim", "block", "attack_1", "attack_2", "attack_3", "dodge", "hit", "death",
               "jump", "in_air", "land", "strafe_l", "strafe_r", "backpedal", "tread", "drown"}
for _key in PLAYER_CLIPS:
    if _key not in _STATE_KEYS and any(w in _key for w in ENGINE_MATCH_WORDS):
        raise SystemExit("characters.py: extra clip key %r contains an engine match word; rename it" % _key)

# Navaros, the last enemy (class 0x5C): each of his four heads is a neck of its own.
BOSS_CLIPS = {"riseup": "Emerging Animation", "ready": "Idle Animation", "maul": "BiteAttackAnim", "breath": "Breath Attack Animation",
              "upright": "Swing Attack Animation", "reel": "Vulnerable Animation", "death": "Death Animation", "sway_l": "Dodge Left Animation",
              "sway_r": "Dodge Right Animation", "sway_back": "Dodge Back Animation"}
ENEMY_CLIPS = {
    "idle": "Base Idle", "walk": "Walk", "run": "Run", "block": "Defense Animations",
    "attack_1": ("Attack Animations", 0), "attack_2": ("Attack Animations", 1), "attack_3": ("Attack Animations", 2),
    "hit": "Hit Rxn Med", "death": "Death", "flee": "Flee", "taunt": "Taunt Animation", "let_go": "Let Go", "land": "Land",
    # What each kind does besides (engine/src/gameplay/EnemyPowers.ts); the names avoid the engine's keywords.
    "flinch_lo": "Hit Rxn Low", "flinch_hi": "Hit Rxn High", "slump_fwd": "Forward Death",
    "slump_2": ("Death", 1), "slump_3": ("Death", 2), "slump_asleep": "Sleep Death", "slump_still": "Idle Death", "taunt_2": ("Taunt Animation", 1),
    "riposte": "Defense Attack Animation", "ub_strike": "Upper Body Attacks", "cheer": "Victory Dance", "backstep": "Walk Backwards",
    "cringe": "Cower", "to_cringe": "Into Cower",
    # 25 Dec 2026: stepping round while it turns, the stance in a fight, and the rest of what the classes name.
    "turn_l": "Turn Left", "turn_r": "Turn Right", "stance": "Combat Ready", "attack_4": ("Attack Animations", 3), "attack_5": ("Attack Animations", 4),
    "attack_6": ("Attack Animations", 5), "duck": "Duck", "mock": "Taunt", "feed": "Feeding", "shuffle": "Waddle Animation", "curl": "Defend",
    "cheer_2": ("Victory Dance", 1),
    "doze_in": "Into Sleep", "doze": "Sleep", "doze_out": "Out Of Sleep", "rise_up": "Out Of Idle",
    # Now and then while it stands about; one name per place in the list, so that a clip listed three times comes three times as often.
    **{f"extra_{i + 1}": ("Spontaneous Idle Anims", i) for i in range(5)},
    "shoot": "Fire", "hop_off": "Start Jump", "hop_down": "End Jump",  # goblins
    "spear_call": " Summon Spear", "spear_aim": "Aim Spear", "hurl": "Throw", "blades_call": "Summon Weapon", "spell": "Animation",  # knights
    "spell_1": "Summon 1", "spell_2": "Summon",  # mages: two spells, two pairs of fields with the same names
    "grab": "Pickup", "grab_l": "Pickup Left", "grab_r": "Pickup Right"}  # giants
PLAYER_CLIPS.update({  # later additions; names again avoid the engine's keywords
    "ride": "Ride (Air)", "ride_ground": "Ride (Ground)", "mount": "Mount", "dismount": "Dismount", "cast": "Use Magic Crystal",
    "push": "Push Rollable", "throw": "Throw", "bow": "Archer Medium", "crouch": "Noncombat Crouched", "climb": "Ladder Up 1",
    "turn_l": "Turn Left", "turn_r": "Turn Right", "dive": "Swan Dive",
    # Original controls (strafe and walk backward): unarmed strafes, walking strafes (Shift), one-handed backpedal.
    "gstrafe_l": "Ground Strafe L", "gstrafe_r": "Ground Strafe R", "wstrafe_l": "Walk Strafe L", "wstrafe_r": "Walk Strafe R",
    "backpedal_1h": "Run Backwards One Handed",
    # Swings from a run or strafe: the original's upper-body clips, played over the legs' run (Wave 6, A11).
    "ub_swing_1": "OneHand UB1", "ub_swing_2": "OneHand UB2", "ub_swing_3": "OneHand UB3",
    "ub_side_swing_l": "Strafe Attack L UB", "ub_side_swing_r": "Strafe Attack R UB",
    # Two-handed weapons ("Weapon Type" 1) have swings of their own; the engine asks for them by name.
    "th_rm": "TwoHand RM1", "th_rh": "TwoHand RH", "th_rl": "TwoHand RL", "th_ub": "TwoHand UB1",
    # The whole block: blade up, a short hold, down again. "block" is only its last frame (blade already down).
    "parry": "Block",
    "reach_low": "=kneelpickup01", "reach_mid": "=pickup01",  # her own pick-up clips (kneeling, standing)
    # Her flinches by the kind of the swing that hit her: h across, o from above, f a thrust (= "hit" when light).
    "reel_h": "=hitrxn_HSL", "reel_o": "=hitrxn_OSL", "reel_big_h": "=hitrxn_HSH", "reel_big_o": "=hitrxn_OSH", "reel_big": "=hitrxn_FSH",
    # The rest of Rynn's own moves (23 Dec 2026), for the complete original movement.
    "unsheathe": "Unsheathe", "nc_rest": "Combat Idle OneHand", "r_1h": "Run OneHanded",
    "tumble_l": "Roll Left", "tumble_r": "Roll Right", "tumble_back": "Roll Back", "cartwheel_l": "Cartwheel L", "cartwheel_r": "Cartwheel R",
    "tumble_l_strike": "Roll L Attack", "tumble_r_strike": "Roll R Attack",
    "land_small": "Landing Small", "land_moving": "Landing Run", "to_crouch": "Noncombat To Crouch", "waddle": "Waddle Forward",
    "ladder_up_2": "Ladder Up 2", "ladder_down_1": "Ladder Down 1", "ladder_down_2": "Ladder Down 2",
    "ladder_rest_ul": "Ladder Up L Idle", "ladder_rest_ur": "Ladder Up R Idle", "ladder_rest_dr": "Ladder Down R Idle",
    "ladder_on_b": "Get On Ladder B", "ladder_off_b": "Get Off Ladder B", "ladder_on_t": "Get On Ladder T", "ladder_off_t": "Get Off Ladder T",
    "turn_180": "180 Turn", "slide_fwd": "Slide Forward", "slide_back": "Slide Backward", "balance": "Balancing", "bow_low": "Archer Low",
    "oh_sh": "OneHand SH", "oh_sm": "OneHand SM", "oh_sl": "OneHand SL", "th_sh": "TwoHand SH", "th_sm": "TwoHand SM", "th_sl": "TwoHand SL",
    "sa_cast": "Fire SA", "sa_thrust": "Special Attack Thrust", "sa_left": "Special Attack Left", "sa_right": "Special Attack Right",
    "sa_spin": "Special Attack Spin", "sa_half": "Special Attack Swing 180", "sa_leap": "Special Attack Jump", "nc_to_r": "Noncombat2Run", "r_to_ready": "Run2Ready", "r_to_ready_l": "Run2ReadyL",
    "w_to_ready": "Walk2Ready", "sl_to_ready": "StrafeL2Ready", "sr_to_ready": "StrafeR2Ready", "slow_w": "Slow Walk", "bump": "Bump Into Wall",
    "to_dive": "InAir To Swan Dive", "backstroke": "Backswim", "to_backstroke": "Swim To Backswim", "from_backstroke": "Backswim To Swim",
    "uw_rest": "Idle Underwater", "uw_to_top": "IdleUW to Tread", "out_of_water": "Swim To Run"})
DRAGON_CLIPS = {
    "idle": "Ready", "walk": "Walk", "run": "Run", "walk_back": "Walk Backward", "strafe_l": "Ground Strafe L",
    "strafe_r": "Ground Strafe R", "fly": "Fly", "fly_to_hover": "Fly-->Hover", "hover": "Hover", "hover_back": "Hover Backwards",
    "soar": "Soar", "air_strafe_l": "Strafe Left Air", "air_strafe_r": "Strafe Right Air", "landing": "Landing", "bite": "Bite",
    "mount": "Mount", "dismount": "Dismount", "crash": "Fly Into Wall", "death": ("Ground Death", 0),
    "air_strafe_up": "Strafe Up", "ground_turn_l": "Turn Left (Gnd)", "ground_turn_r": "Turn Right (Gnd)", "into_wall": "Run Into Wall",
    "fall_start": "Air Death Start", "fall_loop": "Air Death Loop", "fall_impact": "Air Death Impact"}
FLYER_CLIPS = {
    "idle": "Hover", "walk": "Glide", "run": "Flight", "fly_back": "Fly Back", "strafe_l": "Strafe Left", "strafe_r": "Strafe Right",
    "hit": "Hit Reaction", "fall": "Fall", "crash": "Crash", "attack_1": "Physical Attack", "attack_2": "Launch Weapon",
    "attack_3": "Ground Attack", "ground_idle": "Idle", "landing": "Landing", "take_off": "Take Off", "death": "Ground Death"}
# A creature's strikes and flinches carry it: the crawler's "jumpattack" 1.7 m ahead, the tick's leap 5 m, "knockback" 0.8 m
# back. That way leaves the clip and goes into its glTF extras ("travel": [[s, x, z (m)], ...]); the engine moves the body.
CREATURE_TRAVEL = ("attack_1", "attack_2", "attack_3", "attack_4", "attack_5", "attack_6", "riposte", "hit", "flinch_lo", "flinch_hi")
SWINGS = ("attack_1", "attack_2", "attack_3", "attack_4", "attack_5", "attack_6", "riposte", "ub_strike")
FALLS = ("death", "slump_fwd", "slump_2", "slump_3", "slump_asleep", "slump_still")
KEEP_TRAVEL = {"mount", "dismount", "landing", "take_off", "crash", "dive", "death", "drown", "jump", "let_go", "land", *FALLS}  # every other clip is exported in place
FREE_HEIGHT = {"ride", "ride_ground", "mount", "dismount", "climb", "dive", "fly", "fly_to_hover", "hover", "hover_back", "soar",
               "backstroke", "to_backstroke", "from_backstroke", "uw_rest", "uw_to_top", "to_dive", "air_strafe_up",
               "air_strafe_l", "air_strafe_r", "landing", "take_off", "crash", "fall", "fall_start", "fall_loop", "fall_impact", "swim", "tread", "drown", "jump", "in_air", "land", "let_go",
               "cartwheel_l", "cartwheel_r", "flip_forward", "flip_back", "ladder_up_2", "ladder_down_1", "ladder_down_2",
               "ladder_rest_ul", "ladder_rest_ur", "ladder_rest_dr", "ladder_on_b", "ladder_off_b", "ladder_on_t", "ladder_off_t"}  # every other clip is put on the ground


# Arm and leg joints. Export v9 gave these joints the model's own bone length in cutscene clips (Julian's forearm
# pivot sits 0.06 m from his elbow pivot, the clip moves it 0.25 m). Wave 6 A12 measured that Julian's model pivots
# lie far inside his mesh (elbow pivot 0.21 m from the middle, mesh elbow ~0.45 m) and that the clip's lengths fit the
# mesh: the exact keys stretch no edge more than the shortened ones in any scene clip (Julian 2.8x vs 6.4x) and keep
# his hand where the original shows it. Scene clips are now exported exactly as stored; LIMB is kept for checks.
LIMB = re.compile(r"^(l|r|left|right)?_?(arm|bicep|uparm|forearm|hand\d*|wrist|radius|ulna|finger\w*|forefinger\w*|thumb\w*|"
                  r"shoulder|collar|hip|thigh|upperleg|lowerleg|leg|femur|tibia|calf|shin|knee|ankle|heel|foot|toe)$")


def read_clip(db, aid):
    """-> {name, duration, tracks: [[(time, 12 floats), ...] per joint]} or None."""
    a = db.archive("adb") if db else None
    r = a.record(0x0501, aid) if a else None
    if r is None:
        return None
    name, duration = r.text(), r.one("f")
    _original_frames, _frames, flags = r.get("III")  # flag bit 0: the clip plays once and holds (else it loops)
    r = a.record(0x0502, aid)
    keys = [r.get("f12f") for _ in range(r.one("H"))]
    r = a.record(0x0503, aid)
    look = [r.get("II") for _ in range(r.one("H"))]
    return {"name": name, "duration": duration, "loop": not flags & 1, "tracks": [[(k[0], k[1:]) for k in keys[f:f + n]] for f, n in look]}


def find_clip(db, name):
    a = db.archive("adb")
    return next((read_clip(db, e.id) for e in a.of_type(0x0501) if a.body(e).text() == name), None) if a else None


def clips_of(db):
    """Every clip of the database's animation archive, once each."""
    if not hasattr(db, "_all_clips"):
        a = db.archive("adb") if db else None
        db._all_clips = [c for c in (read_clip(db, e.id) for e in a.of_type(0x0501)) if c] if a else []
    return db._all_clips


def read_skeleton(db, mid, channels=None):
    """-> [(name, parent, frame (3x3 rows, joint -> model), pivot, [(vertex, weight)] of LOD 0)] per joint.

    channels: a list that receives the joint index of each attachment channel."""
    r = db.archive("mod").record(0x0208, mid)
    r.raw(64)
    lods = r.one("H")
    for _ in range(lods - 1):
        r.text()
    names, joints = {}, []
    for _ in range(r.one("H")):
        label = r.raw(32).split(b"\0")[0].decode("latin-1")
        names[r.one("i")] = label
    for _ in range(r.one("H")):
        mat, (_, child, sibling) = r.get("12f"), r.get("3i")
        weights = [[r.get("If") for _ in range(r.one("H"))] for _ in range(lods)]
        joints.append((mat, child, sibling, weights[0]))
    parent = [-1] * len(joints)
    for i, j in enumerate(joints):
        c = j[1]
        while c > 0:
            parent[c], c = i, joints[c][2]
    if channels is not None:
        channels.extend(read_channels(r, lods, len(joints)))
    out = []
    for i, (mat, _, _, weights) in enumerate(joints):
        frame = (mat[0:3], mat[3:6], mat[6:9])
        pivot = tuple(-sum(frame[a][b] * mat[9 + b] for b in range(3)) for a in range(3))
        out.append((names.get(i, "joint_%d" % i), parent[i], frame, pivot, weights))
    return out


def body_volume(db, mid):
    """Volume (LU^3) of the body spheres behind the channels of record 0x0208, or None.

    H LODs, then per LOD H count and per sphere H first child, H next sibling, I vertex, f radius, I joint: a tree whose
    leaves are the body (0x10110810 adds up 4.18879 r^3 of the entries without a child)."""
    r = db.archive("mod").record(0x0208, mid)
    try:
        r.raw(64)
        lods = r.one("H")
        for _ in range(lods - 1):
            r.text()
        r.raw(36 * r.one("H"))
        joints = r.one("H")
        for _ in range(joints):
            r.raw(60)
            for _ in range(lods):
                r.raw(8 * r.one("H"))
        for _ in range(lods):
            r.raw(28 * r.one("H"))
        r.raw(4 * r.one("H"))
        for _ in range(r.one("H")):
            r.raw(100)
            for _ in range(r.one("H")):
                r.raw(20)
                r.raw(8 * r.one("H"))
        if r.one("H") != lods:
            return None
        spheres = [r.get("HHIfI") for _ in range(r.one("H"))]
    except Exception:  # an unexpected layout must never stop the export
        return None
    if any(not 0 <= s[3] < 100 or s[4] >= joints for s in spheres):
        return None
    return sum(4.18879 * s[3] ** 3 for s in spheres if s[0] == 0) or None


def read_channels(r, lods, joint_count):
    """Rest of record 0x0208 after the joints -> joint index per channel (attachment points that scenes and classes
    name by number, such as "Right Weapon Channel"), or [] if the layout is not as expected.

    Layout (as documented by OpenDrakan): per LOD a mesh list (H count, 7 x 4 bytes each), the animation list (H count,
    4-byte refs), then the channels: H count, each a 4-byte joint index, two 3x4 float matrices and a list of caps
    (H count; 5 x 4 bytes and an (I, f) vertex list each)."""
    try:
        for _ in range(lods):
            r.raw(28 * r.one("H"))
        r.raw(4 * r.one("H"))
        out = []
        for _ in range(r.one("H")):
            joint = r.one("I")
            r.raw(96)
            for _ in range(r.one("H")):
                r.raw(20)
                r.raw(8 * r.one("H"))
            out.append(joint)
        return out if all(0 <= j < joint_count for j in out) else []
    except Exception:  # an unexpected layout must never stop the export
        return []


def joint_node(i, name):
    """glTF node name of joint i, e.g. j_18_rweapon."""
    return "j_%02d_%s" % (i, "".join(c if c.isalnum() else "_" for c in name.lower()))


def quaternion(m):
    """3x3 rows (column-vector convention) -> (x, y, z, w)."""
    cols = [math.sqrt(sum(m[r][c] ** 2 for r in range(3))) or 1.0 for c in range(3)]
    (a, b, c), (d, e, f), (g, h, i) = [[m[r][k] / cols[k] for k in range(3)] for r in range(3)]
    t = a + e + i
    if t > 0:
        s = 2 * math.sqrt(t + 1)
        q = ((h - f) / s, (c - g) / s, (d - b) / s, s / 4)
    elif a > e and a > i:
        s = 2 * math.sqrt(max(1e-12, 1 + a - e - i))
        q = (s / 4, (b + d) / s, (c + g) / s, (h - f) / s)
    elif e > i:
        s = 2 * math.sqrt(max(1e-12, 1 + e - a - i))
        q = ((b + d) / s, s / 4, (f + h) / s, (c - g) / s)
    else:
        s = 2 * math.sqrt(max(1e-12, 1 + i - a - e))
        q = ((c + g) / s, (f + h) / s, s / 4, (d - b) / s)
    n = math.sqrt(sum(v * v for v in q))
    return tuple(v / n for v in q)


def local_keys(joints, i, track, scale):
    """Source keys of joint i -> [(time, translation in metres, quaternion, scale)] relative to the parent's pivot."""
    _, parent, _, pivot, _ = joints[i]
    base = joints[parent][3] if parent >= 0 else (0.0, 0.0, 0.0)
    out = []
    for t, k in track:
        rows = ((k[0], k[3], k[6]), (k[1], k[4], k[7]), (k[2], k[5], k[8]))
        move = [scale * (sum(rows[a][b] * pivot[b] for b in range(3)) + k[9 + a] - base[a]) for a in range(3)]
        q = quaternion(rows)
        if out and sum(x * y for x, y in zip(q, out[-1][2])) < 0:
            q = tuple(-v for v in q)
        size = [math.sqrt(sum(rows[r][c] ** 2 for r in range(3))) for c in range(3)]  # Rynn's thighs are 4 % longer
        out.append((max(0.0, t), move, q, size))
    return out


def _comes_round(k_first, k_last):
    """True when the root ends as it began but for its way along the ground: the same height (within 0.1 LU, 0.4 m) and turned by no
    more than 30 degrees. A step, a run, a sidestep; not a walk down stairs or a turn."""
    return abs(k_last[10] - k_first[10]) <= 0.1 and _turn(k_first, k_last) <= LOOP_TURN_MAX


LOOP_GAP_MAX = 0.07  # s: the one-frame gap (0.033-0.067 s) a looping clip's tracks end before the clip


LOOP_TURN_MAX = 30  # degrees a joint may turn in that gap; the fastest real moves in Julian's clips turn 30 in a frame


def _turn(k0, k1):
    """Degrees between the rotations of two source keys (3x3 matrices, not normalised)."""
    a, b = k0[:9], k1[:9]
    norm = math.sqrt(sum(x * x for x in a) * sum(x * x for x in b)) or 1
    return math.degrees(math.acos(max(-1, min(1, (3 * sum(x * y for x, y in zip(a, b)) / norm - 1) / 2))))


def close_loop(track, duration, root):
    """Source keys of one joint of a looping clip -> the same keys plus one at the clip's end.

    In the original every track of a looping clip ends a frame before the clip does (0.033-0.067 s, all looping clips
    checked) and plays on from its last key to its first over that frame. The closing key is the first key again, so the
    repeat is seamless instead of holding the last pose and then jumping (the stutter the owner saw). The root carries
    its horizontal travel one frame further (travelling clips keep moving) and its height returns to the start.

    Only for that one-frame gap (LOOP_GAP_MAX). A track that ends longer before its clip (Wartok "deathrear": last key
    2.11 s, clip 2.61 s) holds its last pose: closed over 0.5 s, the key raised the dead Wartoks in 1.1 0.55 m off the
    ground (owner's retest, 22 Dec 2026). `cliptail.py` lists clips that end with such a move."""
    t_last, k_last = track[-1]
    if duration - t_last < 1e-4:
        return track
    if duration - t_last > LOOP_GAP_MAX:
        return track + [(duration, k_last)]
    if root and len(track) > 1:
        # The original carries a travelling root on by its last step over that frame (0x0041d9b0). Held instead, as every root with more than
        # 0.4 m of way was from 22 to 26 Dec 2026, a clip played in place crept 13 cm along and was taken back in its last frame: Rynn "only
        # jumps to the left" with W + D, 83 clips in all, her run and the creatures' steps among them (clipdrift.py).
        t_prev, k_prev = track[-2]
        step = (duration - t_last) / max(1e-6, t_last - t_prev)
        round_ = _comes_round(track[0][1], k_last)
        # Rynn's "1_4down" walks 2.4 m down the temple stairs and turns 145 degrees: led back to its first key it lifted her 1.4 m into the air at
        # each repeat (owner: "rynn is jumping randomly and flying in the church cutscene"). Such a clip keeps its last turn and goes on down.
        k = list(track[0][1] if round_ else k_last)
        for a in ((9, 11) if round_ else (9, 10, 11)):
            k[a] = k_last[a] + (k_last[a] - k_prev[a]) * step
        return track + [(duration, tuple(k))]
    if not root and _turn(track[0][1], k_last) > LOOP_TURN_MAX:
        # No cycle: the limb ends far from where it starts (Julian's "1_3z2" ends with his hand turned 150 degrees), and
        # each scene goes on with another clip there. Closed, the arm snapped back within the last frame (owner, 25 Dec 2026).
        return track + [(duration, k_last)]
    return track + [(duration, track[0][1])]


# Rynn's moves that carry her: how far, how high and how much they turn her comes from the clip's own root.
MOVE_CLIPS = ("dodge", "tumble_l", "tumble_r", "tumble_back", "cartwheel_l", "cartwheel_r", "flip_forward", "flip_back",
              "tumble_l_strike", "tumble_r_strike", "land", "land_small", "land_moving", "to_crouch", "waddle", "sa_thrust", "sa_left",
              "sa_right", "sa_spin", "sa_half", "sa_leap", "climb", "ladder_up_2", "ladder_down_1", "ladder_down_2",
              "ladder_on_b", "ladder_off_b", "ladder_on_t", "ladder_off_t", "to_dive", "dive", "out_of_water", "backstroke",
              "slide_fwd", "slide_back", "push", "swim", "reel_big_h", "reel_big_o", "reel_big")


# Moves whose way is a curve: the whole way of the root leaves the clip and goes to balance.json ("path"), so the engine
# carries her body along it (True: height too). Turns: the angle the original turns her by (class library 0x1005d990
# for the special attacks, 0x10060bd0 for the flip, 0x100787a0 for the ladder), + to her left.
PATH_CLIPS = {"cartwheel_l": True, "cartwheel_r": True, "flip_forward": True, "flip_back": True, "ladder_on_b": True,
              "ladder_off_b": True, "ladder_on_t": True, "ladder_off_t": True, "sa_thrust": False, "sa_left": False,
              "sa_right": False, "sa_spin": False, "sa_half": False, "sa_leap": False,
              "tumble_l_strike": False, "tumble_r_strike": False,
              "reel_big_h": False, "reel_big_o": False, "reel_big": False}
# 0x10079cb0 turns her by pi over the heavy flinch from the side.
MOVE_TURNS = {"reel_big_h": math.pi, "flip_forward": math.pi, "sa_right": math.pi / 2, "sa_left": -1.3508848, "sa_spin": -math.pi, "ladder_on_t": -math.pi}
STEP_CLIPS = {"climb", "ladder_up_2", "ladder_down_1", "ladder_down_2"}  # one rung each: the engine lifts her evenly


def _move_at(name, key, first, share):
    """Way of the body (LU) at a root key: root = way + turn(share) * first root place."""
    a = MOVE_TURNS.get(name, 0.0) * share
    c, s = math.cos(a), math.sin(a)
    return (key[0] - (c * first[0] + s * first[2]), key[1] - first[1] if PATH_CLIPS[name] else 0.0,
            key[2] - (c * first[2] - s * first[0]))


def without_path(name, keys):
    """Root keys with the body's way and turn taken out (the engine adds them back)."""
    first, end = keys[0][1], keys[-1][0] or 1.0
    out = []
    for t, p, q, *rest in keys:
        h = -MOVE_TURNS.get(name, 0.0) * t / end / 2
        c, s = math.cos(h), math.sin(h)
        x, y, z, w = q
        out.append((t, [first[0], first[1] if PATH_CLIPS[name] else p[1], first[2]],
                    (c * x + s * z, c * y + s * w, c * z - s * x, c * w - s * y), *rest))
    return out


def clip_move(clip, name=""):
    """-> {seconds, x, y, z (m, model axes: she looks along -Z), turn (rad)} between the root's first and last key."""
    a, b = clip["tracks"][0][0][1], clip["tracks"][0][-1][1]
    turn = math.atan2(a[2] * b[8] - a[8] * b[2], a[2] * b[2] + a[8] * b[8])
    return {"seconds": round(clip["duration"], 3), "x": round((b[9] - a[9]) * 4, 3), "y": round((b[10] - a[10]) * 4, 3),
            "z": round((b[11] - a[11]) * 4, 3), "turn": round(MOVE_TURNS.get(name, 0.0 if name in PATH_CLIPS else turn), 4),
            **({"path": _path(clip, name)} if name in PATH_CLIPS else {})}


def _path(clip, name):
    """[[seconds, x, y, z (m)], ...] about every 1/20 s, along the clip's root track."""
    track = clip["tracks"][0]
    first, end, out = track[0][1][9:12], track[-1][0] or 1.0, []
    for i, (t, k) in enumerate(track):
        if i in (0, len(track) - 1) or t - out[-1][0] >= 0.049:
            out.append([round(t, 3), *(round(v * 4, 3) for v in _move_at(name, k[9:12], first, t / end))])
    return out


def in_place(keys):
    """Remove the steady horizontal travel between the first and the last key of the root."""
    if len(keys) < 2 or keys[-1][0] <= keys[0][0]:
        return keys
    (t0, a), (t1, b) = keys[0][:2], keys[-1][:2]
    return [(t, [p[0] - (b[0] - a[0]) * (t - t0) / (t1 - t0), p[1], p[2] - (b[2] - a[2]) * (t - t0) / (t1 - t0)], *rest)
            for t, p, *rest in keys]


def travel_of(keys):
    """[[s, x, z (m)], ...] about every 1/20 s along the root's ground track, or None when it stays within 0.1 m."""
    first, out = keys[0][1], []
    for i, (t, p, *_) in enumerate(keys):
        if i in (0, len(keys) - 1) or t - out[-1][0] >= 0.049:
            out.append([round(t, 3), round(p[0] - first[0], 3), round(p[2] - first[2], 3)])
    return out if max(math.hypot(x, z) for _, x, z in out) > 0.1 else None


RAW_LOW_SAMPLES = 9  # fixed times per scene clip for its lowest point (start, end and 7 between)


def lowest_point(joints, verts, weights, clip, at):
    """Height (LU) of the lowest skinned vertex at one time of a clip."""
    world = []
    for (_, parent, _, _, _), track in zip(joints, clip["tracks"]):
        k = ([k for t, k in track if t <= at + 1e-4] or [track[0][1]])[-1]
        m = [[k[a + 3 * b] for b in range(3)] + [k[9 + a]] for a in range(3)]
        if parent >= 0:
            p = world[parent]
            m = [[sum(p[a][c] * m[c][b] for c in range(3)) + (p[a][3] if b == 3 else 0) for b in range(4)] for a in range(3)]
        world.append(m)
    rows = [m[1] for m in world]
    return min(sum(w * (rows[j][0] * v[0] + rows[j][1] * v[1] + rows[j][2] * v[2] + rows[j][3]) for j, w in zip(js, ws) if w)
               for v, (js, ws) in zip(verts, weights))


def drawn_vertices(model):
    """Indices of vertices that belong to a triangle with an area; a few models keep hidden leftovers."""
    out = set()
    for p in model.polys:
        ids = [v[0] for v in p.verts]
        for k in range(1, len(ids) - 1):
            a, b, c = (model.verts[i] for i in (ids[0], ids[k], ids[k + 1]))
            u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
            if sum((u[i - 2] * v[i - 1] - u[i - 1] * v[i - 2]) ** 2 for i in range(3)) > 1e-18:
                out.update((ids[0], ids[k], ids[k + 1]))
    return sorted(out)


def vertex_weights(joints, count):
    """-> [((4 joints), (4 weights))] per vertex, normalised."""
    per = [[] for _ in range(count)]
    for i, joint in enumerate(joints):
        for v, w in joint[4]:
            if v < count and w > 0:
                per[v].append((w, i))
    out = []
    for p in per:
        p = sorted(p, reverse=True)[:4] or [(1.0, 0)]
        total = sum(w for w, _ in p)
        p += [(0.0, 0)] * (4 - len(p))
        out.append((tuple(i for _, i in p), tuple(w / total for w, _ in p)))
    return out


def other_body(joints, clip, body, scale, name, rate=30.0):
    """A clip of one skeleton on another model that has the same named joints in another rest pose (Navaros's headless
    model, modelled in the curve of his neck) -> dict for Glb.skin.

    A joint's posed frame is its skin rotation times its rest frame; the other model's joint takes the same posed frame."""
    def mul(a, b):
        return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]

    def turn(a, v):
        return [sum(a[i][k] * v[k] for k in range(3)) for i in range(3)]

    def flip(a):
        return [list(c) for c in zip(*a)]

    index = {j[0]: i for i, j in enumerate(joints)}
    tracks = [[] for _ in body]
    count = max(2, int(math.ceil(clip["duration"] * rate)) + 1)
    for s in range(count):
        at = clip["duration"] * s / (count - 1)
        skin = []
        for (_, parent, _, _, _), track in zip(joints, clip["tracks"]):
            k = min(track, key=lambda q: abs(q[0] - at))[1]
            rot, move = [[k[a + 3 * b] for b in range(3)] for a in range(3)], [k[9], k[10], k[11]]
            if parent >= 0:
                pr, pm = skin[parent]
                rot, move = mul(pr, rot), [x + y for x, y in zip(turn(pr, move), pm)]
            skin.append((rot, move))
        posed = []
        for i, (label, parent, frame, _, _) in enumerate(body):
            j = index[label]
            rot = mul(mul(skin[j][0], joints[j][2]), flip(frame))
            place = [x + y for x, y in zip(turn(skin[j][0], joints[j][3]), skin[j][1])]
            posed.append((rot, place))
            if parent < 0:
                local, move = rot, place
            else:
                back = flip(posed[parent][0])
                local, move = mul(back, rot), turn(back, [x - y for x, y in zip(place, posed[parent][1])])
            q = quaternion(local)
            if tracks[i] and sum(x * y for x, y in zip(q, tracks[i][-1][2])) < 0:
                q = tuple(-v for v in q)
            tracks[i].append((at, [scale * v for v in move], q, [1.0, 1.0, 1.0]))
    nodes = [{"name": joint_node(i, label), "parent": parent,
              "translation": [scale * (pivot[a] - (body[parent][3][a] if parent >= 0 else 0)) for a in range(3)],
              "bind": [scale * v for v in pivot]} for i, (label, parent, _, pivot, _) in enumerate(body)]
    return {"nodes": nodes, "extra": [], "clips": {name: tracks}, "clipExtras": {}}


def _posed(joints, clip, at, wanted):
    """Places (LU) of the root and of one joint at a time of a clip, between the keys."""
    world = []
    for (_, parent, _, _, _), track in zip(joints[:wanted + 1], clip["tracks"]):
        after = next((n for n, (t, _) in enumerate(track) if t >= at), len(track) - 1)
        (t0, a), (t1, b) = track[max(0, after - 1)], track[after]
        s = 0.0 if t1 <= t0 else min(1.0, max(0.0, (at - t0) / (t1 - t0)))
        k = [x + (y - x) * s for x, y in zip(a, b)]
        m = [[k[r + 3 * c] for c in range(3)] + [k[9 + r]] for r in range(3)]
        if parent >= 0:
            p = world[parent]
            m = [[sum(p[r][q] * m[q][c] for q in range(3)) + (p[r][3] if c == 3 else 0) for c in range(4)] for r in range(3)]
        world.append(m)
    return [[sum(world[j][r][c] * joints[j][3][c] for c in range(3)) + world[j][r][3] for r in range(3)] for j in (0, wanted)]


def swing_kind(joints, clip, channels):
    """0 across, 1 from above, 2 a thrust: 0x100fe770 looks at the striking joint every 1/30 s. A strike lasts from the
    moment it is faster (against the body) than 3.5 LU/s until it is slower than 2 LU/s; the longest side of its way
    decides (0x100fe700). No strike that fast: 0."""
    kind, step = 0, 1 / 30
    for channel in channels:
        if not 0 <= channel < len(joints):
            continue
        body, hand = _posed(joints, clip, 0.0, channel)
        since, at = None, step
        while at < clip["duration"] + step / 2:
            body2, hand2 = _posed(joints, clip, at, channel)
            speed = math.dist([h - b for h, b in zip(hand2, body2)], [h - b for h, b in zip(hand, body)]) / step
            if speed > 3.5:
                since = since or hand
            over = since and (speed < 2.0 or at + step >= clip["duration"] + step / 2)
            if over:
                x, y, z = (abs(p - q) for p, q in zip(hand2, since))
                kind = 0 if x > y and x > z else 1 if y > x and y > z else 2
                since = None
            body, hand, at = body2, hand2, at + step
    return kind


class Character:
    """Everything the exporter needs to write one skinned model."""

    def __init__(self, class_db, fields, mdb, model, names, clips=None, stations=None):
        """names: clip name -> class field. clips: ready-made clips of cutscene actors, exported exactly as stored.
        stations: {original name: clip} played at way points ("Anim to Play"); exported as act_1, act_2... with the
        original name in the clip's extras ("source"), because the engine matches clip names by words."""
        self.channels = []
        self.joints = read_skeleton(mdb, model.id, self.channels)
        self.weights = vertex_weights(self.joints, len(model.verts))
        self.clips, self.missing, self.raw = {}, [], clips is not None
        self.creature = names is ENEMY_CLIPS
        if self.raw:
            self.clips = {k: c for k, c in clips.items() if len(c["tracks"]) == len(self.joints) and all(c["tracks"])}
            self.missing = sorted(set(clips) - set(self.clips))
            self.low, self.foot, self.weapon_joint, self.left_joint = {}, 0.0, None, None
            # Lowest drawn vertex of each scene clip (LU below the model origin, at RAW_LOW_SAMPLES fixed times): lets
            # the engine set people on the floor by their real pose, the same at any frame rate (Wave 6 A7).
            drawn = drawn_vertices(model)
            verts, weights = [model.verts[i] for i in drawn], [self.weights[i] for i in drawn]
            self.raw_low = {name: min(lowest_point(self.joints, verts, weights, clip, clip["duration"] * i / (RAW_LOW_SAMPLES - 1))
                                      for i in range(RAW_LOW_SAMPLES))
                            for name, clip in self.clips.items()} if verts else {}
            return
        for name, field in names.items():
            field, n = field if isinstance(field, tuple) else (field, 0)
            ref = fields.get(field)
            if isinstance(ref, list):
                ref = ref[n] if n < len(ref) else None
            clip = read_clip(*class_db.follow(ref)) if isinstance(ref, tuple) and ref != (0, 0) else None
            if field.startswith("="):
                clip = find_clip(mdb, field[1:])
            if clip and len(clip["tracks"]) == len(self.joints) and all(clip["tracks"]):
                self.clips[name] = clip
            elif n == 0:
                self.missing.append("%s (%s)" % (name, field))
        self.sources = {}
        for source, clip in sorted((stations or {}).items()):
            if len(clip["tracks"]) == len(self.joints) and all(clip["tracks"]):
                self.sources["act_%d" % (len(self.sources) + 1)] = source
                self.clips["act_%d" % len(self.sources)] = clip
        # Nothing is dropped (owner, 25 Dec 2026: "any export shouldn't drop any clips or scripts"): every other clip the class names, in whatever field,
        # and every clip of the model's own archive that fits its skeleton. "field" in the extras says where the class uses it.
        have = {c["name"] for c in self.clips.values()}
        self.fields_of = {}
        for field, value in fields.items():
            for ref in value if isinstance(value, list) else [value]:
                if getattr(ref, "kind", None) != "clip" or tuple(ref) == (0, 0):
                    continue
                clip = read_clip(*class_db.follow(ref))
                if clip:
                    self.fields_of.setdefault(clip["name"], []).append(field)
                    self._add_more(clip, have)
        # Clips of the archive that no field names: into a file of their own beside the model (models/more/), which the game does not load.
        # They fit by the number of joints only, so some belong to another creature with as many.
        self.more = {}
        for clip in clips_of(mdb):
            if clip["name"] not in have and len(clip["tracks"]) == len(self.joints) and all(clip["tracks"]):
                have.add(clip["name"])
                self.more["more_%d" % (len(self.more) + 1)] = clip
        for name in HOLD_LAST:
            clip = self.clips.get(name)
            if clip and not clip.get("loop", True):
                # The original plays it once and holds the last frame while the button is held; the engine loops this
                # state, so the exported clip is that held frame (looping the whole clip waved the guard up and down).
                self.clips[name] = dict(clip, duration=0.5, tracks=[[(0.0, tr[-1][1]), (0.5, tr[-1][1])] for tr in clip["tracks"]])
        drawn = drawn_vertices(model)
        verts, weights = [model.verts[i] for i in drawn], [self.weights[i] for i in drawn]
        self.low = {name: [lowest_point(self.joints, verts, weights, clip, t) for t in self.times(clip)]
                    for name, clip in self.clips.items() if name not in FREE_HEIGHT and name not in self.sources}
        strikers = [fields["Weapon Channel"]] if self.creature and isinstance(fields.get("Weapon Channel"), int) and fields["Weapon Channel"] >= 0 else []
        for c in reversed(fields.get("Dmg Inflicting Chans") or []) if self.creature else ():
            strikers.append(c)
        self.swings = {name: swing_kind(self.joints, self.clips[name], strikers) for name in SWINGS if self.creature and strikers and name in self.clips}
        self.foot = min(self.low["idle"]) if "idle" in self.clips else None
        channel = fields.get("Right Weapon Channel", fields.get("Weapon Channel", -1))
        self.weapon_joint = channel if isinstance(channel, int) and 0 <= channel < len(self.joints) else None
        left = fields.get("Left Weapon Channel", -1)  # Rynn holds bows in her left hand
        self.left_joint = left if isinstance(left, int) and 0 < left < len(self.joints) else None
        self.mounts = [(node, fields[channel]) for node, thing, channel in (("shield", "Shield Object", "Shield Channel"),
                                                                            ("head_mount", "Head attachment object", "Head Channel"))
                       if self.creature and isinstance(fields.get(thing), tuple) and fields[thing][0]
                       and isinstance(fields.get(channel), int) and 0 <= fields[channel] < len(self.joints)]

    def only_more(self):
        """This character with nothing but the clips that no class field names, as stored."""
        other = object.__new__(Character)
        other.__dict__.update(self.__dict__, clips=self.more, sources={n: c["name"] for n, c in self.more.items()}, low={}, swings={}, raw=False, creature=False)
        return other

    def _add_more(self, clip, have):
        if clip["name"] in have or len(clip["tracks"]) != len(self.joints) or not all(clip["tracks"]):
            return
        have.add(clip["name"])
        key = "act_%d" % (len(self.sources) + 1)
        self.sources[key] = clip["name"]
        self.clips[key] = clip

    @staticmethod
    def times(clip):
        return [t for t, _ in clip["tracks"][0]] if len(clip["tracks"][0]) > 8 else [clip["duration"] * i / 8 for i in range(9)]

    def ground(self, name, t):
        """Height correction (LU): constant, except for death, which only rises where the body would sink in."""
        if name not in self.low:
            return 0.0
        low = [y - self.foot for y in self.low[name]]
        if name not in FALLS:
            return -min(low)
        times = self.times(self.clips[name])
        return max(0.0, -low[min(range(len(low)), key=lambda i: abs(times[i] - t))])

    def skin(self, scale):
        """-> dict for Glb.skin. Original weapon models attach to weapon_r unrotated (blade along +Z)."""
        lift = (0.0, -self.foot * scale, 0.0)
        nodes = [{"name": joint_node(i, name), "parent": parent,
                  "translation": [scale * (pivot[a] - (self.joints[parent][3][a] if parent >= 0 else 0)) +
                                  (lift[a] if parent < 0 else 0) for a in range(3)],
                  "bind": [scale * pivot[a] + lift[a] for a in range(3)]}
                 for i, (name, parent, _, pivot, _) in enumerate(self.joints)]
        clips, travels = {}, {}
        for name, clip in self.clips.items():
            tracks = []
            for i, track in enumerate(clip["tracks"]):
                if clip.get("loop"):
                    track = close_loop(track, clip["duration"], self.joints[i][1] < 0)
                elif i == 0 and track[-1][0] < clip["duration"] - 1e-3:
                    track = track + [(clip["duration"], track[-1][1])]
                keys = local_keys(self.joints, i, track, scale)
                if self.joints[i][1] < 0:
                    if not self.raw and name in PATH_CLIPS and self.joints and "dodge" in self.clips:
                        keys = without_path(name, keys)
                    elif self.creature and name in CREATURE_TRAVEL and travel_of(keys):
                        travels[name] = travel_of(keys)
                        first = keys[0][1]
                        keys = [(t, [first[0], p[1], first[2]], *rest) for t, p, *rest in keys]
                    else:
                        keys = keys if self.raw or name in KEEP_TRAVEL else in_place(keys)
                    if not self.raw and name in STEP_CLIPS and "dodge" in self.clips and keys[-1][0] > 0:
                        rise = (keys[-1][1][1] - keys[0][1][1]) / keys[-1][0]
                        keys = [(t, [p[0], p[1] - rise * t, p[2]], *rest) for t, p, *rest in keys]
                    keys = [(t, [p[0], p[1] + lift[1] + scale * self.ground(name, t), p[2]], *rest) for t, p, *rest in keys]
                tracks.append(keys)
            clips[name] = tracks
        extra = []
        if self.weapon_joint is not None:
            frame = [(-r[0], r[1], -r[2]) for r in self.joints[self.weapon_joint][2]]  # half a turn: checked on renders
            extra.append({"name": "weapon_r", "parent": self.weapon_joint, "rotation": list(quaternion(frame))})
        if getattr(self, "left_joint", None) is not None:
            frame = [(-r[0], r[1], -r[2]) for r in self.joints[self.left_joint][2]]
            extra.append({"name": "weapon_l", "parent": self.left_joint, "rotation": list(quaternion(frame))})
        for node, joint in getattr(self, "mounts", ()):
            frame = [(-r[0], r[1], -r[2]) for r in self.joints[joint][2]]
            extra.append({"name": node, "parent": joint, "rotation": list(quaternion(frame))})
        if self.raw:  # cutscene actors: one node per attachment channel, oriented like weapon_r, for held objects
            for c, j in enumerate(self.channels):
                frame = [(-r[0], r[1], -r[2]) for r in self.joints[j][2]]
                extra.append({"name": "channel_%d" % c, "parent": j, "rotation": list(quaternion(frame))})
        lowest = {name: round(low * scale, 4) for name, low in getattr(self, "raw_low", {}).items()}
        extras = {n: {"lowest": v} for n, v in lowest.items()}
        for n, v in travels.items():
            extras.setdefault(n, {})["travel"] = v
        for n, v in getattr(self, "swings", {}).items():
            extras.setdefault(n, {})["swing"] = v
        for n, v in getattr(self, "sources", {}).items():
            if n not in self.clips:
                continue
            extras.setdefault(n, {}).update(source=v, loop=bool(self.clips[n].get("loop")))
        for n, c in self.clips.items():
            if not self.raw:
                extras.setdefault(n, {}).setdefault("source", c["name"])
                if self.fields_of.get(c["name"]):
                    extras[n]["fields"] = sorted(set(self.fields_of[c["name"]]))
        return {"nodes": nodes, "extra": extra, "clips": clips, "clipExtras": extras}
