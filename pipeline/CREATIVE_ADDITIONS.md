# Our own additions: where the remake differs from the original on purpose

Everything not listed here should behave like the original. A difference that is not on this list is a bug.
Decided by the owner (creative director) unless marked "made to fit", which the owner may overrule at any time.

## Rynn

| Addition | The original | Since | Where |
|---|---|---|---|
| Health as a sphere at the top left | Orb at the bottom | 23 Dec 2026 | `ui/RetroHud.ts` |
| Pocket: she reaches into it with her right hand, sheathes and draws her weapon round it | Inventory page | 23 Dec 2026 | `OnFootMode.openPocket` |
| Picking up: she bends or reaches, the item goes when her hand is there (clips: made to fit) | Items vanish on touch | 24 Dec 2026 | `InteractableSystem.stepReach` |
| Sound when a weapon is drawn | Only the sheathe sound | 24 Dec 2026 | `OnFootMode` |
| Keys 1 to 3 draw the first three weapons, 4 goes through the others | Its own weapon keys | 24 Dec 2026 | `KeyBindings.ts` |
| Block with empty hands: a kickboxing guard that takes off 25% of a blow (owner: "only small amount"; the number is made to fit). Put together from her own clips: legs of her block, fists of her jump. Crouched: her own crouched block. Until 25 Dec: the crouched block standing too, 75% | No own pose; a block takes off 75% | 25 Dec 2026 | `BareGuard.ts`, `CombatSystem.BARE_BLOCK` |
| The start of every level is saved by itself; "Restart level" and a death before the first checkpoint go back to it with what she carried then (made to fit) | Not checked in the game files | 25 Dec 2026 | `Engine.ts` |
| When Arokh is shot down she feels it and dies too (owner's rule) | Not checked in the game files | 24 Dec 2026 | `CombatSystem.dieWithArokh` |
| (Gone since 25 Dec 2026, owner: "like original".) A river that carries her over a drop of 4 m or more kills her | Two deadly zones only: so now here too | 24 Dec 2026 | removed |
| Trees cannot be climbed; a felled one can be walked on | Not possible | 24 Dec 2026 | `CollisionWorld` "noFooting" |
| A flip's last pose lasts until she lands | Clip ends in the air | 24 Dec 2026 | `OnFootMode` |
| Swimming turns and leans like Arokh in flight; she swims exactly where the camera looks (owner: "more like Arokh flight vibes"). Point she tilts round and the look needed to dive: made to fit | Also steers by her look, at most 60 degrees up and down (0x1007a5e0); no such lean found | 25 Dec 2026 | `OnFootMode.stepSwimming` |
| A fall with no ground below kills after 40 m | No such rule found | 25 Dec 2026 | `OnFootMode.floorBelow` |
| Dead, she can neither move nor turn (owner) | Not checked | 25 Dec 2026 | `OnFootMode.setDead` |
| Coming back: only where there is ground and room now, else an earlier safe place | Not checked | 25 Dec 2026 | `Engine.placeToStand` |

## Fights

| Addition | The original | Since | Where |
|---|---|---|---|
| Difficulty "Impossible": the original's own rule with 190% (Rynn 52 health, enemies 190%; the number is made to fit: very hard, still possible). It can be changed in the game. Until 25 Dec Easy and Hard had numbers of ours | Easy 75%, Normal, Hard 128%, chosen at New Game: now here too (0x1013a900) | 25 Dec 2026 | `GameSettings.ts` |
| No red flash when she is hit | Faint red flash, 0.1 s | 24 Dec 2026 | `Engine.ts` |
| Creatures' blows do not go through walls, nor do hers | Not traced | 24 Dec 2026 | `CombatSystem.wallBetween` |
| Crawlers stay near her after a hit (owner's wish) | They run away, says the owner; not found in the game files yet | 24 Dec 2026 | `EnemyAI.ts` |
| Pushing back an enemy with a blow: 4.2 m/s at most | Not checked | 24 Dec 2026 | `EnemyAI.ts` |
| **Optional, off:** death and return in the style of Dark Souls ("YOU DIED", until 25 Dec 2026 "Fallen"; lights leave her body and come back, sparks rise and her hair sways while she gets up) | None | 24 Dec 2026 | `gameplay/SoulReturn.ts`, Options |
| In that return she lies on the floor, slowly gets up and can move only once she stands (owner) | None | 25 Dec 2026 | `SoulReturn.ts`, `Engine.ts` |
| Dead bodies are solid (owner). A low mound, so that they close no way: made to fit | Whether they block was not found; that they bleed and burst when struck is original (0x101148e0) | 25 Dec 2026 | `EnemyAI.layDown` |

## World, picture, sound

| Addition | The original | Since | Where |
|---|---|---|---|
| E opens hinged doors | She pushes them open by walking into them | 23 Dec 2026 | `InteractableSystem.ts` |
| A closing door that hits her swings open again (owner) | No such rule: her body pushes doors (0x100467e0) | 25 Dec 2026 | `InteractableSystem.ts` |
| Soft shadows cast by the level's light | None found | before | `RendererManager.ts` |
| Volume changes glide; sliders and keys in the game | Sliders in the menu | 24 Dec 2026 | `AudioManager.ts` |
| Brightness starts higher on phones (1.6 instead of 1.2) | Gamma 1.2 | 24 Dec 2026 | `GameSettings.ts` |
| Jumps of a figure inside a scene are glided over | Shown as recorded | 24 Dec 2026 | `cutscene/SeamSmoother.ts` |
| A loaded game goes on with the song it was saved with | Not checked | 24 Dec 2026 | `AtmospherePlayer.ts` |
| Pieces of broken boxes roll, tip over and come to rest like small boxes | Not checked in detail | 24 Dec 2026 | `world/PieceBody.ts` |
| Swimming at 45 degrees with two keys (25 Dec 2026: still there, on top of swimming where she looks) | Not checked | 24 Dec 2026 | `OnFootMode.ts` |
| The spiral of a spell's ribbon ends softly; blending counted for 30 pictures a second | Depends on the frame rate | 24 Dec 2026 | `Ribbon.ts`, `ClipPlayer.ts` |
| Logos "Klodenosis" ("made with Klod"), "Vibin' Software" and "Copilotka by Micromyagki" before the title (owner; until 25 Dec 2026 night: Claudenosis, Vibe Software, Copilotka by Microslop); drawn here, moving with the original's times. Off under Options | Psygnosis and Surreal logos (Intro Level, scenes Intro 1 and 2) | 25 Dec 2026 | `ui/OpeningLogos.ts` |
| Geralt the rabbit on the owl's branch in the title scene, with the words "Geralt Pictures Presents" (owner). Options: Geralt with his swords (as delivered), Geralt after his photo, the owl; the words can be changed | The owl, no words | 25 Dec 2026 | `render/TitleGuest.ts`, `GeraltBunny.ts` |
| Arokh answers 1.5 s after Rynn's call | Pause not known | 25 Dec 2026 | `FlightMode.ts` |
| On foot she never arrives over a drop deeper than 12 m after a level change; she then stands at the level's own start | Not checked | 25 Dec 2026 | `Engine.ts` |
| She walks up steeper slopes than in the original (owner: "Make it isn't that strict") | Stricter | 25 Dec 2026 | `CollisionWorld.ts` |
| While she swims, water within 0.7 m still holds her at a bank | Not checked | 26 Dec 2026 | `OnFootMode.ts` |
| At most 40 stuck arrows stay | Not checked | 25 Dec 2026 | arrows |
| Giants trample at most once a second; one size for all hurting joints of a creature | Not read | 26 Dec 2026 | `EnemyAI.ts` |
| A swing goes to the side from 38% of the stick on (touch, gamepad) | Keys only | 26 Dec 2026 | `OnFootMode.ts` |
| Arokh begins to land only below 6 m/s, and leans in curves; the view does not run ahead of him without limit | Own limit, not read | 26 Dec 2026 | `FlightMode.ts` |
| A clip that would begin again for less than 0.12 s before the next one holds its last picture | It would begin again | 26 Dec 2026 | `ScenePlayer.ts` |
| Sounds of a level wait for the end of its loading screen | Not checked | 26 Dec 2026 | `AudioManager.ts` |
| Touch controls | None | before | `ui/TouchControls.ts` |
| Default keys M, N, B, X, F, G, V | Others | 24 Dec 2026 | `KeyBindings.ts` |

## Follows the original, may change later (owner, 24 Dec 2026)

- Ladders are climbed slowly. Arokh glides only while diving.

- Not wanted by anybody, needed (25 Dec 2026): a creature placed in the air by the level survives its first drop (three mages, 14 to 19 m). What the original does with them is unknown.
- Nobody stands on a tree (owner, 24 Dec 2026). The original has no such rule: a flat branch would carry her (26 Dec 2026).
- A house stays switched on while she is inside it (26 Dec 2026), so that its floor cannot vanish under her.
- The view along the bow takes 0.25 s to come and go, and the mouse is slower in it by the same share as the picture is nearer (26 Dec 2026). The view itself is the original's.
- A succubus does not land in water, and leaves when she cannot walk on (26 Dec 2026).
- Arokh can still be called while she is in a cave if there is open sky above her; in the original he does not come then (26 Dec 2026). A broken floor is gone 3 s after it fell.
- Scenes on a wide screen (26 Dec 2026): changes the original hid beside its 4:3 picture wait for the next cut (WideShots.ts). Legs go at the pace of the path, and who has arrived stands (Strides.ts).
- She stands on land up to 45 degrees (original 33; owner, 25 Dec 2026, wanted it looser). Things: 45 as in the original (26 Dec 2026).
- A blow judges the height of a creature by rule, not by the blade: a spider on the floor can be struck standing (26 Dec 2026). A fist has no blade: the old wedge.
- The breath leaves Arokh along his head, but the aim help may still turn it by up to 9 degrees (26 Dec 2026).
- Arokh's Shift (27 m/s level) has no counterpart in the original; everything else about his speed is the original's since 26 Dec 2026. Tapping keys quickly does not change his wing beat before 0.13 s.
- Swimming forward at the surface costs no air while her head is out (owner, 26 Dec 2026); in the original it does.
- Arokh's walk: the right forearm is led to the beginning of the round; the original's own data springs there (26 Dec 2026).
- Light and flicker of our torches: the original's three flame classes carry the light colour 0, 0, 0; its rooms are lit in the level itself (26 Dec 2026).
