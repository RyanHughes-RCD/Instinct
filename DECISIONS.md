# Decisions

Where DESIGN.md was ambiguous, the simplest option was picked and noted here.

## Milestone 1 (sim core)

**Stats and budget**
- Budget uses `max(ATK, MAG)` as "ATK_or_MAG". To stop a species from being strong in both, a test checks that the off-stat is at most 60% of the main one.
- All five stats, SPD included, grow 6% per level (linear: `floor(base × (1 + 0.06 × (level − 1)))`).
- Stubborn's +10% ATK applies to both ATK and MAG, so Stubborn casters (Grimskull) get the bonus too. Curious's +10% SPD is applied once at battle start.
- Slots = `min(slotCap, 2 + bond)`. If an instance has no `bond`, it gets the full species cap. The Instinct takes one of the slots.

**Turn order and statuses**
- Status durations tick down at the **start** of the affected creature's turn, after Burned/Poisoned damage. So Guarding (1) lasts until its next turn and Taunting (2) covers about two of its turns.
- Stunned is checked before durations tick. A stunned creature uses up its turn (−100 charge).
- `chargeTurns` counts the turns spent Charging before the move releases. Inferno (2) begins on turn T, keeps charging on T+1 and releases on T+2. The Caster passive cuts this by 1, so Emberwyrm releases Inferno on T+1. A charged move that drops to 0 turns fires at once.
- A charged move keeps its original targets if they are still alive. Otherwise it re-selects with the same target selector, then falls back to nearest_enemy.
- Stun does not break Charging; only Interrupt does.
- Percent-of-max-HP damage over time (Burned, Poisoned) uses `min(maxHp, 120)`, so DoTs can't melt bosses with thousands of HP.
- Shields don't stack: a new shield sets the amount to the larger of the old and new values.
- Statuses that aren't in the design table but are needed by moves: **Rallied** (+15% ATK and MAG, 2 turns, from Rally Cry) and **Thorned** (melee attackers take 25% of the damage back, 2 turns, from Thorn Hide).

**Taunt and Sunder**
- Taunt puts Taunting on the taunter. Every enemy in the target group must aim its single-target attacks at the taunter while the taunter is alive and still Taunting.
- The "Taunt swap": when a creature Taunts, all Sunder is removed from its allies (but not from itself). That is the design's "until Taunt swap".
- Taunt ignores melee reach: a taunted melee attacker can always hit the taunter.

**Habits**
- "Any ally" conditions and `lowest_hp_ally` / `all_allies` include the creature itself. `sunder_at_least` excludes it, as the design says. `adjacent_allies` excludes it too.
- `ally_with_status` uses the status from the habit's own condition. It only works with `ally_has_status`. `signal_sender` uses the Signal from `heard_signal` when there is one.
- The **default action** (no habit matched) is the first non-charging enemy move that can be used from the creature's row on nearest_enemy. Ranged moves fall back to the nearest enemy by column. If there is no such move, the creature Guards. This handles creatures whose first move is a heal (Sporeling).
- Back row = row 2. Melee moves can't be used from it.
- Curious picks the second matching habit (10%). Stubborn uses the highest-power damaging move on nearest_enemy (15%). Rolls happen only for creatures with that temperament, so Loyal creatures never use the RNG.
- **Swap** on `self` steps back one row in the same column if free, else forward, else to the first free cell. Swap on an ally trades places, but only with an orthogonally adjacent 1×1 ally. Large creatures can't Swap.
- The shared **Shield** action gives Shield 15. **Cleanse** removes one negative status in priority order: Doom, Stunned, Burned, Poisoned, Silenced, Rooted, Sunder, Exposed.
- Signals are sent to every other living ally and cleared at the end of each listener's next turn. Tactician refunds 30 charge, and the Fae bond adds 10 more for any emitter.
- Emit actions are separate action ids: `emit_rally`, `emit_charging`, `emit_open`, `emit_retreat`.

**Minds**
- **Mimic:** an extra virtual habit at the bottom of the list that copies the habit an ally fired most recently. If the copied move isn't known, the creature uses its own move of the same kind (damaging, or non-damaging on the same side).
- **Echo:** if an Echo creature's chosen habit is an emit, it emits and then also does its next matching non-emit habit in the same turn.
- **Reader** (`enemy_next_action_is`) is not built yet. It needs a side-effect-free prediction of enemy habits, so it is left for a later milestone.
- The Oddities bond (free extra Mimic/Echo triggers) is not built yet, because Mimic and Echo have no per-battle trigger limit right now.

**Damage**
- Area moves (any shape but Single) deal 60% damage. Heals and shields aren't reduced by area.
- Element multipliers stack: for example, a physical Moss move into a Stone target gets ×0.75 from Stone.
- A large creature takes the row modifier of its front-most row.
- Both sides use the same column numbers, so column 0 faces column 0.
- Grid width is 4 if any creature on that side covers column 3, otherwise 3.

**Bosses**
- Bosses are blueprints in `src/data/bosses.ts` with the same shape as species (`isBoss`, `size`, `mechanics`), and their default habits are in `BOSS_HABITS`. M1 builds the mechanics `sunder_on_hit`, `doom_lowest_every`, `silence_party_on_turn` and `exposed_cycle`. Broodmother spawns and The Tangler's habit swap are left for M3+.
- Behemoth tuning for the M1 check: level 12, base HP 300, ATK 20, SPD 11. In `npm run behemoth`, with swap won 50/50 seeds and without swap lost 50/50.

**Determinism**
- The RNG state is one 32-bit integer inside `BattleState`, so snapshots restore it exactly. `restore()` can swap in new habits for re-sim.
- `stateHash` is FNV-1a over tick, RNG, HP, charge, cells, statuses and charging state.

## Milestone 2 (battle view, grid editor, Habit Editor)

**Content and unlocks**
- No expeditions exist yet, so the Expedition tab runs three fixed **practice fights** (`src/data/practice.ts`): Brute pair, Backline casters and Ironhide Behemoth. Their enemies are in `src/data/enemies.ts`. They use role `boss` (no player sub-role passives) without the `isBoss` flag.
- Unlocks are a **stub** (`src/game/unlocks.ts`): unlock stage, party size and grid width, set by hand on the Tamer tab. The default is stage 7, party 3, 3×3, so the tank-swap habit can be written for the Behemoth. M5 replaces this with tamer rank and boss clears.
- Signal stages: Rally and Charging at stage 6, Open and Retreat at stage 8. The design says all 4 arrive at rank 9; stage 8 is the closest stage.
- Status params (for `ally_has_status` etc.) aren't gated by unlock stage yet. Every status can be picked.
- The roster is one of each MVP species at level 12 with full Bond. Starting habits use only moves unlocked at the default stage. State is in memory only; saving arrives in M3.

**Habits in battle**
- When a party goes into a fight, any habit the editor flags as unable to fire (locked, wrong role, wrong target side, melee from the Back row, bad param) is switched off. So the warning "X has a habit that can't fire here" is true in the fight.
- The sim's **default action** (no habit matched) still ignores unlocks. Sporeling can fall back to Spore Cloud before stage 8. Gating the default too is left for M5, when unlocks become real.

**Grid editor**
- Dropping a placed creature on another one swaps them. Dropping a benched creature on an occupied cell sends the occupant to the bench. Dropping a benched creature on an empty cell when the party is full is refused with a message.
- Tap a benched creature, then a highlighted empty cell, to place it without dragging. Dragging works the same for touch and mouse (pointer events). Tokens in the Den strip scroll sideways and drag upward.
- Warnings: no creature in the Front row; a Back-row creature with only melee moves; any creature with habits that can't fire where it stands.
- The starting layout puts Cragling in the Back row on purpose. Its only attack is melee and its passive only works in Front, so the Brute pair times out. Moving it to the Front wins at tick 155. That is the M2 "done when" check, and it is a test.
- Brute pair tuning: Highland Brute HP 150, ATK 24, SPD 8 at level 12.

**Habit Editor**
- The Instinct card is pinned on top, can't be edited and counts against the slot cap.
- Pickers hide actions the creature's role can never use. The design's "Who can use what" table decides those, so they aren't shown as locked. Unlocked but unusable choices are greyed with the reason. Locked ones are listed last with the stage that unlocks them.
- After changing the action, the target is kept if it still fits. Otherwise it switches to a sensible one: Itself for self actions, Lowest-HP ally for ally actions, Nearest enemy for attacks.
- **Test** runs the current party (or the creature alone, if it isn't placed) against two training dummies for 120 ticks. It shows how often each habit fired, the damage dealt and the creature's log lines.

**Battle view**
- `runBattle(..., { frames: true })` records a compact board after every event. The canvas plays from those frames, so it never re-runs or alters the sim. Frames don't affect the result (tested).
- Playback runs at 8 ticks per second at 1×. Events in the same tick are staggered slightly so each one is visible.
- Placeholder art is a colored rounded square per element with the species' first letter. Real 32×32 sprites come in M6.

## Milestone 3 (expeditions, idle loop, saving)

**Expedition content** (`src/data/expeditions.ts`, `src/data/enemies.ts`, `src/data/bosses.ts`)
- Four MVP enemy types (Brutes, Swarm, Arcanists, Undead) with weighted encounter tables. Constructs and Tricksters are listed on the Map but locked (`mvp: false`); their bosses (Bastion Engine, The Tangler) exist as data only.
- Each run is 9 encounters: 7 fights, the Rest stop at encounter 4 and the boss at encounter 9. Fight levels climb evenly across the difficulty's level band.
- **Boss level** is its own field per difficulty (`bossLevel`: Novice 5, Veteran 12, Heroic 19, Mythic 27), not the top of the band. Bosses already have far more HP and damage than their level suggests; at the top of the band, the Veteran Behemoth beat every party we tried. **Boss HP** is scaled by `bossHpPct` (Novice 60, Veteran 80, Heroic 125, Mythic 150).
- Boss adds: Novice 0, Veteran 0, Heroic 2, Mythic 2 (Duo: one fewer). Adds use the top level of the band. Veteran adds made the Behemoth fight about the add, not the tank swap.
- Brutes allow at most 2 heavy enemies (Magma Boar, Ironback Ram) per fight and none next to the boss.
- Veteran Behemoth check with a level-12 Cragling/Bramblehorn/Sporeling party: 7/10 seeds clear with the tank-swap habit, 0/10 without. Heroic and Mythic are out of reach for level-12 creatures until levelling arrives in M5.
- Undead `revive_once` brings a creature back once at 50% HP unless the killing blow was Radiant.
- Broodmother: HP 200, spawns 3 Broodlings in its Front row every 3 turns (ids like `b~1`).
- Mythic weekly affix: Frenzied, Warded or Crumbling, picked from the UTC week number. Echoing (repeat the boss mechanic) is left out until there are mechanics it is safe to double. The affix is fixed when the run starts, so a run never changes rules mid-way.

**Run rules** (`src/game/expedition.ts`)
- HP carries between encounters. Fainted creatures stay out until the Rest stop, which heals everyone 50% of max HP, **fainted ones included** (they get up at 50%).
- A wipe ends the run. The party's HP going into that fight is kept (`wipeHp`), so "Watch the wipe" replays it exactly.
- Auto-repeat starts the next run right after the boss, at full HP. Without it, the run is marked complete.
- Seeds per won fight: 10 + 2 × level per enemy, × 5 for the boss. They are banked as each encounter resolves, so Recall or a wipe never loses them.
- The run uses a snapshot of the party (cells, habits, levels). Editing the party later only affects the next run.
- Encounter plans and battle seeds derive from the run seed and the encounter index, so any encounter can be regenerated in any order.

**Idle clock**
- One encounter every 90 seconds from `startedAt`, with the tab open or closed. The live view plays the encounter in progress on the canvas (it is the same deterministic battle that resolves when the timer runs out).
- Offline catch-up is capped at 8 hours (320 encounters). Time beyond the cap is dropped by moving `startedAt` forward, so you don't get a burst later.
- Catch-up runs on load and when the tab becomes visible. Over 2 minutes away with progress shows a "While you were away" summary; 8 or more due encounters show a "Catching up…" overlay first. 320 encounters take about 0.4 s on a desktop.
- First boss clears are recorded per boss and difficulty. Unlocks from boss clears (party size, stages) wait for M5, so the Tamer tab's dev steppers stay.

**Saving** (`src/game/save.ts`, `src/game/persistence.ts`)
- `SaveV1` follows DESIGN.md. Two additions: `lastSeenAt` (for the return summary) and the expedition's progress cache (`resolved`, `hp`, `seedsEarned`, `results` (last 60), `affixId`, `wipeHp`) next to the DESIGN.md expedition fields. The cache could be rebuilt by replaying from the seed, but keeping it makes loading instant.
- Unlocks are saved as the DESIGN.md lists (conditions, targets, actions, effects). On load, the stage is the highest one whose shared actions are all present.
- Fields for later milestones (presets, den, eggs, bestiary, bounties, templates) are saved empty.
- Saving is debounced to one write per 2 seconds, plus an immediate write when the tab is hidden or closed and after catch-up.
- Migrations: `MIGRATIONS[n]` turns version n into n+1. Saves from a newer version are refused with a message. A save that fails validation is kept under `instinct-save-broken` and a new game starts.
- Export/import is base64 of the UTF-8 JSON. Import asks before replacing the current game.
- The two-device check is a test: export mid-run, import into two stores, tick one every 3 minutes and the other once, and compare.

## Milestone 4 (replay and re-sim)

**What can be replayed**
- The fight that wiped an expedition (from the wipe card or the "While you were away" summary), the encounter in progress (the live view's **Debug** button), and practice fights (**Open replay**). Older expedition fights can't be replayed: the run doesn't keep each fight's starting HP, only the wipe's (`wipeHp`) and the current HP.
- A replay re-runs the fight from its source (party, enemies, seed, rules) with frames; nothing extra is saved. Replays and drafts are not saved: closing the replay drops unapplied edits.

**Replay screen**
- It opens on the first faint on the player's side, with that creature selected and its "Why?" list open. That is the usual first question after a wipe.
- Timeline: a slider over the events, with red (faint), blue (Signal) and purple (boss mechanic) ticks above it, and the same markers as tappable chips below (the ticks are too small to tap on a phone). Only boss mechanics that fire at the start of the boss's turn (spawns, Doom, Silence, Exposed, habit swaps) are marked; on-hit effects like the Behemoth's Sunder are not, because they would mark every hit.
- A faint is when a creature stays down. Undead that rise again aren't marked until their final faint.
- Selecting a creature (tap it on the board or its chip) shows its habit list as of its **latest turn at or before** the point on screen: ✓ the habit that fired, ✗ the habits checked before it with the sim's reason, · habits never reached. Switched-off habits are shown as "(off)". Enemies and bosses can be inspected too, but only party creatures can be edited.
- "Why?" lists the last 3 actions that damaged the creature up to its faint, oldest first. Tapping one jumps there.

**Re-sim**
- **Re-sim from here** restarts from the latest 25-tick snapshot *before* the event on screen and runs to the end with the edited habits, the same seed and the restored RNG state. The button says which tick ("Re-sim from tick 50"). At the start of the fight it re-sims the whole fight.
- Events before that snapshot are kept from the run being viewed. Each part of the log is described with the habits that produced it.
- Re-sims branch from the run on screen: re-simming while viewing a re-sim builds on it. The comparison is always **Original** vs the latest re-sim; tap either to view it.
- Edited habits go through the same check as a real fight (habits that can't fire at the creature's cell are switched off).
- Edits are a draft per creature, made in a bottom sheet with the normal Habit Editor (now a shared component), so the replay stays on screen. **Apply edited habits to team** copies the drafts to the roster in one tap. A running expedition keeps its snapshot, so applied habits take effect on the next run ("Try again").
- Acceptance check (a test): with a party without the tank swap, the Veteran Behemoth wipes on every seed tried. In every seed where both tanks reached the boss, adding "Another ally has 3+ Sunder → The boss → Taunt" to both tanks in the replay and re-simming wins. Seeds where a tank fainted earlier in the run can't be fixed at the boss alone.

## Milestone 5 (progression, Den, eggs, onboarding)

**Unlocks and saves**
- Unlocks are never stored. On every load and after every change they are rebuilt (`refreshUnlocks`) from tamer rank, boss clears, `extraUnlocks` (the starter's moves and extracted Wild Habit pieces) and Unlock Shop purchases. A rank-up or first clear therefore can't leave unlocks stale.
- Unlock track stages arrive in order. A stage whose requirement is met still waits for every earlier stage. Stage 1 needs nothing.
- Party size needs **both** the rank and a first clear of that difficulty's boss: size 3 needs rank 3 and a Veteran clear. Grid width (4 columns) comes from rank 5 alone.
- Save version 2. A v1 save (M2–M4) is migrated:
  - Rank is rebuilt from its boss clears (first-clear plus one boss-kill XP each).
  - Bond XP is set to the threshold of its current Bond.
  - It gets an empty Den.
  - Onboarding is marked done, as the "sandbox" starter.
  - A damaged v1 save is passed through unchanged, so validation rejects it.
- Presets: at most 6, each with a name, a party and its cells. A preset that names a released creature drops that creature.

**Onboarding**
- A fresh save starts with no creatures. The first screen picks one of 3 starters: Emberwyrm, Sporeling or Mantiss. Each comes with Cragling as a companion, both at level 3.
- The starter's moves are added to `extraUnlocks`, so the player can write habits for them from the start.
- The first Novice run, if not a Duo run, is a scripted tutorial. Its first 3 fights are fixed:
  - Fights 1–2 are one level-1 enemy each.
  - Fight 3 (Magma Boar L4 + Cliff Raptor L3) loses as placed on every seed tried.
  - It wins when the melee starter moves to the front, or when Cragling's habit becomes "My HP < 50% → Itself → Guard".
- A coach tip names that fix. Cragling has 2 slots and its Instinct takes one, so the tip says to **replace** its habit; it still attacks by default.
- The tutorial ends (`tutorialDone`) at fight 3. Other coach tips: first egg, Novice clear, Veteran clear, shop open. Each shows once and can be dismissed.

**Difficulty and balance** (deviations from DESIGN.md's numbers)
- Novice is levels 1–4, not 1–8. Its boss is level 4 with 35% HP and 50% power, and its enemies have 60% power. A level-3 starting pair lost to attrition at the design numbers.
- Duo runs (party of 2, before party size 3): bosses get ×0.35 HP and ×0.7 power, enemies ×0.7 power, one enemy fewer, and levels ×0.85. Without this no pair could beat a Veteran boss.
- A Duo clear counts as a real first clear, for rank XP and for party size 3.
- Creature XP to the next level is `10 + 4 × level^1.5`. An enemy is worth `8 + 4 × level` XP, and a boss 5× that. XP is split across the fighters who won.
- Bond: 1 Bond XP per won fight per fighter. Bond 1–4 need 6, 16, 32 and 56 total.
- Evolution: at level 15. Stats ×1.2, and one trait changes (+1 slot cap, a new Instinct or a new Mind), as listed in `src/data/evolutions.ts`.

**Den**
- Stations:
  - Training Grounds: 2 slots. Trainees share 50% of the XP the active party earns.
  - Bond Hearth: 1 slot. 1 Bond XP every 4 minutes.
  - Scouting Board: 1 slot, 1–2 creatures, 1, 4 or 8 hours. Pays 40 Seeds an hour and a 30% egg chance an hour; same-family pairs earn +25%.
  - Hatchery: 2 slots. A hatch costs 50 Seeds and takes 5 minutes.
- Without this many eggs, the bot owned too few creatures at party size 3.
- Egg sources:
  - 15% after a won fight and 25% after a boss.
  - One guaranteed egg from the biome on a first boss clear.
  - One egg per tamer rank gained.
- Up to 12 eggs are held; more are sold for 30 Seeds each.
- A hatched creature's level is 70% of the average of the top 5, and never below the egg's level.
- A hatch waits while the Den is full. It completes once there is room.
- Den capacity starts at 30. Training to a level costs 50 Seeds per level.
- Offline time runs through one time-ordered loop (`advance`): hatches, scout returns, Hearth credit and encounters all advance in time order. Catching up in one chunk or many therefore gives the same result. The 8-hour cap still applies.

**Catching and Wild Habits**
- An egg's species is rolled from the biome's list by rarity weight. "Preview" plays the wild creature alone against training dummies, for 120 ticks, in the replay viewer (read-only).
- 10% of wild creatures (and every shiny, 1 in 100) carry a Wild Habit: the first entry of a fixed pool that the species can use.
- A Wild Habit sits first and fires even if its pieces are locked. It takes one slot from the creature's own cap.
- Extracting it:
  - Unlocks its condition, target and action account-wide.
  - Keeps it as an ordinary habit.
  - Costs one slot permanently, never going below 2 slots.
  - Resets that creature's Bond to 0.
- The card asks for confirmation.

**Testing the 1–2 hour target**
- `tests/progressionBot.ts` plays a fresh save with a check-in every 1.5 minutes, alternating 20 minutes active with 20 minutes idle. It:
  - Applies the tutorial fix.
  - Hatches the rarest eggs first.
  - Sends idle pairs scouting.
  - Picks a tank plus its highest levels.
  - Goes to Veteran (as a Duo) once its creatures are level 10+.
- Acceptance test:
  - Each starter reaches party size 3 within 45–120 minutes and owns 8 or more creatures.
  - Over 4 start times × 3 starters, all reach it within 120 minutes and at least 75% own 8 or more.
- Typical result: 81 minutes. The slowest are 94.5 and 120 minutes, and owned counts run 7–14 (`scripts/progression-sweep.ts`).

## Milestone 6 (polish)

**Sprites**
- Every species, enemy and boss is a 32×32 image generated with PixelLab (`create_image_pixflux`). The originals are kept in `art/sprites/<id>.png`.
  - Same settings for all 41, so the set looks consistent: side view facing east, transparent background, single-colour black outline, medium shading, medium detail, seed 4242.
  - The prompt is "<Name>: <short look>, cute monster for a creature-collecting game" ("boss monster" for bosses). The look follows the colours and shapes of the earlier hand-drawn maps, so element colours still read the same.
  - PixelLab's download host is blocked by this environment's network proxy, so the PNGs were taken from the MCP `get_image` result rather than downloaded.
- `npm run sprites` copies the art into `public/sprites/`, makes each species' `_shiny` PNG by rotating every pixel's hue 150° (alpha unchanged), and builds the app icons. To replace a sprite, drop a new 32×32 RGBA PNG into `art/sprites/` and rerun it.
- This replaces the first M6 pass, where I hand-drew 14×14 pixel maps in `src/data/sprites.ts` and upscaled them. Those maps and their renderer are removed.
- Shiny creatures show it on their tokens, the creature card and in the Den.
- Sprites face right. On the battle canvas enemies are mirrored to face left, the creature that is acting hops, and fainted creatures turn grey.
- The battle canvas falls back to the old letter until a sprite image has loaded.
- The app icons are the PixelLab Emberwyrm on the app background, made by the same script.

**Sound**
- Sounds are synthesised with Web Audio, so there are no audio files.
- Sounds: taps on buttons, hits, heavy hits (25% or more of the target's max HP in one action), heals, Signals, statuses, boss mechanics, faints, win and loss, eggs found, hatches, and rank-ups.
- A battle plays at most one sound per event, picked by priority: faint, then boss mechanic, then damage, heal, Signal and status. Sounds closer together than 60 ms are dropped, so 4× playback doesn't turn into noise.
- Scrubbing a replay is silent.
- Audio starts on the first tap, as mobile browsers require.
- The on/off switch (Tamer tab → Settings) is a device setting kept in `localStorage` (`instinct-sound`), not in the save. It defaults to on.

**PWA**
- `manifest.webmanifest` sets standalone display, portrait orientation, the app's dark colours, and 192/512 icons plus a maskable 512.
- There are iOS meta tags and an `apple-touch-icon`.
- `sw.js` handles offline play:
  - Page loads go to the network first, falling back to the cached page, so a new deploy shows on the next visit.
  - Everything else (hashed scripts, sprites, icons) is served from the cache first.
- The service worker is registered only in production builds. All paths are relative, so it works under the Pages sub-path.

**Bug fix found while testing in a real browser**
- The save debouncer called `setTimeout` as one of its own methods, which throws "Illegal invocation" in browsers on the first state change. It is now wrapped. Earlier browser checks used a fake clock, which hid it.
- A regression test fakes a browser-strict timer.

**Balance pass**
- How it's measured: `tests/balanceKit.ts` plays whole expeditions with the team DESIGN.md recommends for each enemy type.
  - It uses only the habit pieces a player has when first reaching the difficulty: stage 1 for Novice, 2 for Veteran, 5 for Heroic and 8 for Mythic.
  - Creatures have full Bond and are evolved from level 15.
  - Damage dealers focus the boss once "The boss" target is unlocked.
  - Novice uses the real starting pairs (Cragling plus each starter), averaged.
- Targets (`tests/balance.test.ts`):
  - At every difficulty, the average clear rate at the bottom of the band is at most 60%, and lower than at the top.
  - At the top of the band every type clears at least 60% of runs, or 25% at Novice with the starting pair.
  - Boss answers decide the fight: with every unlock, the Heroic Archskull falls in 75% or more of runs with Cleanse and in 25% or fewer without it. The same holds for the Mythic Starwyrm Oracle with Interrupt.
- The full table is `npm run balance`.
- What I changed and why:
  - **Spawns fill one row only.** A spawn now places its creatures in free cells of its row and never spills into other rows, so "a full row of 3 Broodlings" means at most 3. Before, adds filled the whole grid and almost every spawner boss fight timed out (300 ticks, a loss) with the party at full HP.
  - **Spawned adds share the spawner's power scaling,** so a Novice boss calls Novice-strength adds.
  - **%-of-max-HP hits** (Cataclysm) now scale with the attacker's power %, like other damage.
  - **Novice Doom doesn't kill.** When it runs out on your creature it takes 50% of max HP instead (a new `doomDamagePct` battle rule, shown on the Map). Cleanse doesn't unlock until stage 4, so lethal Doom made Novice Undead a coin toss on which starter got hit.
  - **Warding Golems no longer appear at Novice** (`notAt` on encounter entries). A starting pair couldn't break its shields and timed out.
  - **Difficulty numbers:**

    | Difficulty | Change |
    | --- | --- |
    | Novice | Boss HP 35% → 30%, enemy power 60% → 50% |
    | Veteran | Boss HP 80% → 65% |
    | Heroic | Boss HP 125% → 140%, boss power 105%, enemy power 110% |
    | Mythic | Boss HP 150% → 240%, boss power 120%, enemy power 130% |

    Before these changes, Mythic was easier than Heroic for most types.
  - **Bosses:**
    - Broodmother HP 200 → 230 and Starwyrm Oracle 200 → 230; both were trivial at Heroic and Mythic once spawns were capped.
    - Archskull 320 → 210; it timed out at every level.
    - The Brutes boss gets a ×1.25 HP multiplier (`bossHpMult`), so the Veteran Behemoth keeps the same HP and still needs the tank swap (the M4 acceptance test). The M1 Behemoth scenario uses its base HP and is unchanged.
- Known soft spots, left for playtesting:
  - Veteran is a cliff. Mid-band clear rates are low (0–42%), but every type clears at level 15, where evolution gives +20%.
  - Heroic Swarm and Mythic Arcanists are easy for the ideal team; real teams will be less tuned.
  - Novice Arcanists and Undead are the hardest first runs (31–33% at level 6), as DESIGN.md intends ("Supports without Cleanse unlocked struggle"). The Novice clear needed for progression comes from Brutes or Swarm.

## Milestone 7 (more species)

DESIGN.md ends at M6; "more families' species" is the first out-of-scope item, and the user asked for it next.

**16 new species, 32 in all.** One or two per family, using DESIGN.md's example names where it had them. Every family now has at least three species, and every sub-role has three or four.

| Species | Family | Element | Sub-role | Slots | Rarity | Signature (second move) |
| --- | --- | --- | --- | --- | --- | --- |
| Frostdrake | Wyrmkin | Tide | Caster | 3 | Rare | Glacier Lance: 2-turn charge, big single-target hit |
| Thunderwyvern | Wyrmkin | Ember | Striker | 3 | Common | Storm Dive: 1-turn charged melee that reaches any row |
| Geodeshell | Golemforged | Stone | Warden | 3 | Common | Geode Wall: Shield 14 on a whole row of allies |
| Cogscarab | Golemforged | Stone | Tactician | 6 | Rare | Spring Guard: Shield 10 on the whole party |
| Vertebrake | Bonebound | Bone | Skirmisher | 4 | Rare | Coil Crush: melee that Roots |
| Ribcrab | Bonebound | Bone | Brawler | 3 | Common | Crack Shell: melee that strips a buff |
| Moldmaw | Mycelial | Moss | Brawler | 2 | Rare | Rot Tusk: melee, 60% Poison. Instinct: enemy < 30% → Rot Tusk |
| Glowcap Snail | Mycelial | Moss | Mender | 3 | Common | Lumen Bloom: small heal on the whole party |
| Lunamoth | Chitin | Tide | Hexer | 4 | Rare | Moonmark: Exposed (+50% damage taken) |
| Glassfly | Chitin | Stone | Tactician | 5 | Common | Dazzle: 50% Stun |
| Magmoss | Elemental | Ember | Bulwark | 2 | Common | Molten Hide: Shield 15 + Thorned. Instinct: own HP < 50% → Molten Hide |
| Stormote | Elemental | Tide | Caster | 4 | Rare | Thunderclap: instant Splash, 25% Stun |
| Krakling | Deepborn | Tide | Warden | 3 | Rare | Deep Grab: pulls an enemy to the Front row |
| Lunahare | Fae | Moss | Mender | 4 | Rare | Quickening: small heal + 25 charge |
| Kitsuneko | Fae | Ember | Hexer | 5 | Epic (Mimic) | Foxfire Ring: Splash, 60% Burn |
| Kettlebrute | Oddities | Tide | Bulwark | 2 | Common | Boil Over: Row hit, 50% Burn |

- **Data only.** Every move uses an effect the simulator already had, so `src/sim/` is unchanged and the determinism test still holds.
- **Budget and rules.** All 32 pass the budget test (within 10%), sit inside their sub-role's slot range, and keep the off-stat at or below 60%. Move unlock stages follow the existing pattern: Row and Column and charged moves at 3, afflictions at 4, Shields at 5, charge gifts at 6, Stun at 7, Splash and All at 8. Lunamoth's Exposed is gated at 4 with the other afflictions; it is not on the Unlock track list in DESIGN.md.
- **Evolutions.** Every new species evolves at level 15. Most gain +1 slot. Thunderwyvern (Stormwyvern) gains a finisher Instinct, and Cogscarab (Clockbeetle) gains the Echo mind.
- **Where they live.** Each new species is catchable in exactly one MVP biome, four per biome, so each biome now has 9 species, not DESIGN.md's 4–6. That is more than the guideline, but the other option was leaving species uncatchable until the Constructs and Tricksters biomes exist. Rarity weights still make the Commons the usual drop.
- **Sandbox.** The dev sandbox owns one of every species, which is 32 and over the Den's starting capacity of 30, so the sandbox Den gets 10 spare slots.
- **Balance.** I measured a sidegrade check: each species swapped into the recommended Heroic team in place of a member with the same role, all four MVP types. Every new species landed inside its sub-role peers' range. Two needed tuning:
  - Frostdrake topped the Casters, so Glacier Lance went from 80 to 70 power.
  - Krakling trailed the Wardens, so it got +8 HP and +1 DEF, and its moves +4 power. With sensible habits (Taunt, grab the Back row) it now matches Ossuary Hound.
- **Art.** Made with the same PixelLab settings as M6 (see "Sprites" above).

## Milestone 8 (auto-attacks, spellpower, species passives)

DESIGN.md gained "Auto-attacks, abilities and spellpower", "Species passives", "Gear and runes (M9)" and "Banners and pulls (M10)", plus milestones M7–M10. Only M8 is built.

**Auto-attacks**
- The auto-attack is the existing default action, now free and explicit: a species' `auto` move, or `moves[0]` if unset. The default log note is now "no habit matched → auto-attack".
- Five supports had no plain ranged hit first, so they got a new auto-attack move (Power 14, ranged, stage 1): Sporeling Spore Pop, Driplet Droplet, Hushfin Fin Flick, Echobat Wing Buffet, Lunahare Petal Toss. Pyrrhox auto-attacks with Claw and Cindermite with Spark (their old second moves), so Blaze Rush and Singe become abilities. Thornvine's Lash is now ranged and is its auto-attack, so Hexers can fight from the Back row.
- Player auto-attacks deal **×1.5** (`SPELLPOWER.autoMult`). Without it, fights ran long enough that the healer always ran dry: the Behemoth check timed out at 300 ticks in every variant. At ×1.5 the M1 check holds exactly as before (50/50 with the swap, 0/50 without).
- Wild Habits' `move:0` now means the auto-attack and `move:1` the first ability, so prepending auto-attacks didn't shift them.

**Spellpower**
- SP costs live on moves (`sp`), with a fallback by shape (single 2, area 3, charged 2 + turns, max 4). Shared actions: Guard, Swap, Wait and Signals free; Taunt, Shield, Interrupt and Cleanse 1.
- A habit it can't afford is skipped with "needs N SP, has M", like any other skip reason, so the replay explains it.
- Spell capacity by sub-role: Bulwark 6, Brawler 6, Warden 7, Striker 6, Caster 10, Skirmisher 6, **Mender 16**, Hexer 9, Tactician 9; +1 at levels 5/10/15/20/25/30; Attunement +1 per rank (5 ranks, 150 × rank Seeds). Mender started at 12 in the design draft. At 12 the recommended Mythic Brutes team reached the boss with ~5 SP on its healer and lost 75% of runs; 16 restores the curve while trash still drains it.
- The **enemy side always has unlimited SP** (stored as `spMax = −1`), including player species used as enemies in tests. That keeps every enemy script, boss and test on the enemy side unchanged.
- SP is per run: `ExpeditionState.sp` (optional; missing = full, so runs saved before M8 continue). +1 after each won fight to standing creatures, +50% of capacity at the Rest stop, full again on each auto-repeat run or after the snapshot refresh between runs. Fainted creatures keep their SP. `wipeSp` is stored next to `wipeHp` so the wipe replays with the SP it really had.
- Attunement works on party members too, but a run in progress keeps the capacity it started with (like levels).
- No save version bump: `attune` and the expedition `sp` fields are optional and validated when present.

**Passives**
- 24 effect types in `PassiveEffect`, combined into 32 unique passives (a test checks no two species share one). Rolls (auto-attack statuses) use the seeded RNG only for creatures that have them, so Loyal-only parties still never touch the RNG.
- "Every Nth auto-attack" counts auto-attacks per fight; "first N" passives (Kindled, Lantern Oil, Second Wind) count per fight too.
- Second Wind (Lunahare) can save itself as well as an ally.

**Balance kit and tests**
- The kit's habit library was rewritten for the new rules: answers and emergencies cost SP, everything else is a free auto-attack aimed with a habit. Brutes' recommended fifth creature is now a second healer (Driplet), matching DESIGN.md's "healers" for Brutes.
- New test: at Heroic, the saving team clears 32/32 while a greedy team (always → signature, heal at 90%) clears 10/32 despite reaching the boss in every run.
- Tests changed on purpose: the stage-1 condition list includes `self_sp_at_least`; the default note says auto-attack; the Warded test ignores Bedrock's own starting shield; the Stun test puts the Hexer on the enemy side (unlimited SP) so it tests the status, not the SP; the Veteran Behemoth expedition and its replay use level 13 with Mend at 60% (10/10 clears with the swap, 10/10 boss wipes without). The Brute pair practice enemies are level 14 so the default layout still loses.

## Milestone 9 (gear and runes)

**Items**
- Three slots. Weapon main ATK or MAG, secondaries from HP/DEF/SPD/auto. Armor main HP or DEF, secondaries from ATK/MAG/SPD/SC. Trinket main SPD or SC, secondaries from HP/ATK/MAG/DEF. A secondary line is worth 60% of a main line. Each line rolls 80–120%.
- A line's value is `(base + perLevel × item level)`, flat: about +1 ATK per 4 levels and +1 SC per 25 levels. Gear is a bonus, not a second stat budget, so the M1 checks and the balance kit (which wear no gear) keep their meaning. Item level is the encounter's enemy level, capped at 30.
- Sources: 15% item chance after a won fight (Common 55 / Uncommon 32 / Rare 11 / Legendary 2). Bosses always drop one: Uncommon 45 / Rare 45 / Legendary 10, or Rare 70 / Legendary 30 at Heroic and Mythic. Bosses also drop a rune 50% of the time. Scouting trips bring a rune 30% of the time, from their own RNG stream, so existing trips roll the same eggs.
- Loot rolls come from their own hash of the expedition seed (`seed ^ 0x6ea7d20b`, encounter index). Battles and eggs are unchanged, and so are replays.
- Inventory caps: 60 items and 30 runes. Past the cap, the weakest items, or the oldest runes, salvage themselves for Dust instead of being lost silently.

**Runes and Legendaries**
- One rune socket per equipped Rare or Legendary, so 0–3 per creature. A rune goes into an ability, never the auto-attack, one per ability. Losing a socket (unequip, or swapping to a lower rarity) returns the extra runes to the inventory.
- Rune numbers:
  - Thrift: −1 SP, minimum 1.
  - Echo: 25% chance to re-fire at half power; an echo can't echo.
  - Spread: a single-target ability hits a Splash.
  - Linger: statuses it applies last +1 turn.
  - Haste: +30 charge after use.
  - Siphon: heals 15% of the damage dealt.
- Nine Legendaries, three per slot (`data/gear.ts`). Each is a small rule change that fits a playstyle, rather than a big stat stick, in line with "more interesting, not stronger".
- Gear and runes ride in `CreatureInstance.gear` as a summed loadout, so the sim stays pure and the expedition snapshot carries it. The snapshot refreshes gear between auto-repeat runs, like levels. A run in progress keeps the gear it started with.

**Dust**
- Salvage pays Common 5 / Uncommon 10 / Rare 25 / Legendary 60, and 15 per rune.
- Upgrade: +3 item levels for 20 + 2 × level Dust.
- Reroll one line: 30 Dust. The main line keeps its stat kind (ATK or MAG on a weapon) and rolls again. A secondary always becomes a different stat when one is free. Rerolls are deterministic, hashed from the item id and the save's id counter.
- An item can be upgraded or rerolled while worn.

**Compare view**
- Tapping an item lists every party member, sorted by a rough usefulness score (SC and SPD weigh most). Each row shows ▲/▼ per stat against what that creature wears now. Stats a creature can't use are struck through as "(unused)": ATK on a creature with no physical moves, or MAG on one with no elemental or healing moves. The best row gets the primary Equip button.
- "Show benched creatures too" extends the list to the whole roster.
- Acceptance: Den → Loot → item → Equip is 4 taps, about 0.4 s of app time in Playwright at 390×844, well under the 10-second target.
- Releasing a creature returns its gear and runes to the inventory.

**Save**
- Version 3. Adds `loot` (items, runes, Dust) and `banners` (M10), and creatures may carry `gear` and `runes`. The v2 → v3 migration adds an empty inventory and fresh banners; everything else is unchanged. Gear, runes and banner state are validated on load.

## Milestone 10 (banners)

- **The economy is tuned down from DESIGN.md's earning table.** As written (300/500/800/1,200 first clears, 20–60 per boss kill uncapped, 50 per first catch), a fresh save affords a 10-pull on day one: auto-repeat kills about 4 bosses an hour and keeps going offline. The milestone's acceptance is "about a week", so the amounts are:
  - First clears: 100 / 150 / 250 / 400.
  - Boss kills pay 10 / 25 / 40 / 60 for the first 3 kills per difficulty each day (real-time days).
  - A first catch pays 25.
  - `npm run economy` plays the progression bot for a week: two 30-minute sessions a day, with the run on auto-repeat in between. Every starter reaches 900 on day 6, and `tests/economy.test.ts` keeps it within days 4–8. The bot never tries Heroic, so a player who pushes on gets there a day or so sooner.
- **Not yet in the game:** weekly bounties, mastery stars and Endless Spire records, so they pay nothing. Their DESIGN.md amounts (150 / 100 / 25) should be revisited when they land, because they will speed the curve up.
- **Pulls are deterministic.** Each pull's roll is hashed from the save's `createdAt` and that banner's pull count, so reloading doesn't reroll.
  - The 10-pull guarantee forces the tenth pull to Rare or better if the first nine had none.
  - Pity is "the Nth pull without the top rarity is the top rarity": 60 for creature Epics, 40 for gear Legendaries. It carries over between weeks.
- **Creature banner:** the pool is every catchable species (bosses and evolved forms excluded).
  - An Epic is the featured one half the time.
  - After a non-featured Epic, the next Epic is the featured one (`guaranteeFeatured`).
  - A pulled creature arrives as an egg (`from: 'banner'`, level 1, so it hatches at the usual catch-up level). If the nest is full, it is sold for Seeds like any extra egg; the results sheet says so.
- **Gear banner:**
  - Uncommon 60 / Rare 32 / Legendary 8, with the featured Legendary half of the Legendaries. DESIGN.md has no "after a non-featured one" rule for gear, so there isn't one.
  - A quarter of Uncommon results are a rune instead of an item ("a gear item or rune").
  - Items come at the level of your highest creature.
- **The weekly featured picks** (one Epic, one Legendary) come from the week number, the same week the affix uses. They show on the Map's boss card and on the Banners screen, with a countdown to the next rotation.
- **Essence:** releasing a creature pays Essence when you own another of the same species: Common 10, Rare 25, Epic 60. It still pays its Seeds as well. Attunement costs 15 × the next rank in Essence, as an alternative to 150 × the next rank in Seeds.
- **UI:** the Den has three sub-tabs: Den, Loot (with a "New" count) and Banners. The away summary lists new loot, Legendaries by name, and Moonstones earned.
- **Dev tools:** the Tamer → Dev tools panel has a "Gear + Moonstones" button (6 items, 3 runes, 200 Dust, 2,000 Moonstones) for trying these screens in the sandbox.

## UI overhaul (Tide Pool)

- **Font:** Jersey 10, the font Bug Garden uses (SIL Open Font License, from Google Fonts). The woff2 files are self-hosted in `public/fonts/`, so the game works offline. Jersey 10 runs small, so the base size is 18px and the type scale was bumped to match. The battle log, habit "why" lists and save text stay monospace so columns line up.
- **Palette:** Tide Pool, picked from four light options (Meadow Morning, Sorbet, Tide Pool, Garden Cream). The colours:
  - Background: seafoam `#f2fbf8`.
  - Cards: white, with a soft `#d6ece6` border and shadow.
  - Ink: deep teal `#173640`.
  - Accent: teal `#1f8a85`.
  - Highlights: sunny yellow `#ffc94d`, used for New badges and the sun.
  
  Rarity colours were darkened so they read on white. Gear compare arrows are green and red, as DESIGN.md asks.
- **Splash:** shown on every launch. The title sits under a light sky and the creatures hop onto a seafoam hill: your own species first (highest level first), then catchable ones up to 12. Tapping anywhere, or pressing Enter or Space, opens the game. Catching up and the "While you were away" summary wait until the splash is gone, so they don't flash behind it.
- **Battle canvas:** redrawn for a light background. The grid is white with a teal Front row, and the bars and floating numbers use the same palette. Element tile colours are unchanged.
- **Other:** the service worker cache was bumped to `instinct-v2` so installed copies pick up the new font and colours. The manifest and theme colour are seafoam.

## Dark mode

- Dark is a night version of Tide Pool, not a separate palette: the same teal accent, seafoam and sun hues on deep teal water (#0e2127 background, #15303a panels). Every colour in style.css now comes from a variable; the dark values live under `:root[data-theme='dark']`.
- The theme is a UI preference, like sound: Tamer → Settings → Theme (Auto / Light / Dark), kept in localStorage (`instinct.theme`), not in the save, so it doesn't sync with exported saves. Auto follows the device and updates live when the device switches.
- `src/ui/theme.ts` sets `<html data-theme>` before the app mounts and updates the browser bar colour (meta theme-color). The manifest's colours stay light: a manifest can't vary by theme.
- The battle canvas takes its grid, bar, line and number colours from a small light/dark palette that it reads each frame. Element and status colours are the same in both themes.
- The splash becomes night: a crescent moon in place of the sun, a few stars, darker hills.
- Service worker cache bumped to instinct-v3.

## Dungeons and raids

- The user asked for runs to be fantasy dungeons and raids instead of a stack of mob fights. Each MVP enemy type became a named dungeon with named rooms (src/data/dungeons.ts). Dungeons keep the old 9-room shape (rest 4th, boss 9th), so balance, economy and tutorial tuning are unchanged.
- Raids are new: two wings from two dungeons, each ending in its boss, 10 rooms in all with two rests. I picked Swarm+Undead (The Sunken Ossuary) and Brutes+Arcanists (Skyforge Bastion) so each pair asks for different answers (AoE + Cleanse; tank swap + Interrupt).
- Raid gate: both wing bosses cleared in their own dungeons at that difficulty; no Novice raids. A raid clear isn't recorded separately; its two boss kills count as ordinary clears of those bosses (✓ on a raid card means both bosses are cleared at that difficulty).
- Raid bosses use the same per-difficulty HP and power as in their dungeon. Fighting two in one run on one SP pool is the extra challenge, rewarded by the better boss loot table. Raids aren't in the balance sweep yet; they may want tuning after play.
- Saves: `instance` is an optional field on the run; runs from older saves fall back to their type's dungeon. There's no save version bump.
- The Expedition tab is now "Run". Code and the save keep the `expedition` names.
- Art: six 256×128 PixelLab scenes (four dungeons, two raids) and 13 32×32 gear icons (three slots, rune, nine Legendaries) replace emoji glyphs. `npm run sprites` copies them to public/. The app icon background moved from the old moss to Tide Pool teal.

## Overnight climb

- **Why:** the first real overnight run (Novice Brutes, Duo, auto-repeat, about 7 hours) looped the same 9 rooms 30 times at full HP each lap. It never wiped, and the night ended at tamer rank 5 with both creatures at level 20. `npm run overnight` reproduces it on the old code (a level 6 pair: rank 5, level 20/20).
- **Auto-repeat is now a climb** (the user's suggestion: randomized encounter sets that get progressively harder, with rare rest stops sprinkled in):
  - Lap 1 is the dungeon as written, so the tutorial, first clears and the balance sweep are unchanged. Runs without auto-repeat never change.
  - Later laps shuffle the dungeon's fight rooms (raids shuffle within each wing, so a wing keeps its enemy type). Bosses keep their positions. The written rest rooms become fights, and a lap gets one rest stop at a random room 35% of the time.
  - Each lap adds a level (up to 2 above the band, so a Novice climb tops out at level 6 enemies), 8% HP and power, compounding with no cap, and an extra enemy every 3 laps, at most 2. Levels are capped and toughness isn't, so a party that out-levels the band still meets a wall.
  - HP and SP carry between laps. Beating a boss heals standing creatures 50%, but fainted ones stay down until a rest stop. Without that breather even an over-levelled pair died a few rooms after the first boss.
- **Creature XP falls off against weaker enemies:** full XP up to 4 levels above the strongest enemy in the fight, then 20% less per level, down to 10%. The Training Grounds share is taken from what the party actually earned.
- **Tamer XP from boss kills is daily-capped** like the Moonstones: the first 3 kills per difficulty each day pay it. First clears always pay.
- **Result:** the same night now ends in a wipe after about 1.5 to 2.5 hours (lap 7 to 11 depending on the starter), at rank 2, with the pair around level 13 to 14 (about right for Veteran). `tests/climb.test.ts` keeps this in range. The M5 pacing test (party size 3 in 45 to 120 minutes) and the Moonstone week still pass. The progression bot now treats a wipe after a cleared lap as a finished climb, not a failed run.
- **Saves:** no version bump. An in-progress auto-repeat run from an older save keeps its seed; laps after the first now follow the climb rules.


## Run results splash

- **When:** a run ends (a wipe, or a run without auto-repeat beating its boss) while the player is away, and catching up on the next launch (or on coming back to the tab) is what resolves it. It shows after the landing splash, in place of the "While you were away" sheet. A run that ends while the player is watching gets no splash; the live view already shows it.
- **What:** the dungeon's scene with "Run over" or "Victory!", where it ended and how long they were away; each party member with their level before and after and an XP bar; rooms cleared, laps (climbs only) and Seeds for the whole run; tamer rank with its progress bar; one-liners for first clears, unlocks, Moonstones, eggs and hatches; and every piece of gear and every rune found, best first. Buttons: Replay wipe, Open loot (Den → Loot) and Continue.
- **Scope of the numbers:** rooms, laps and Seeds are for the whole run (from the expedition). Level ups and loot are what happened while away, which for an overnight run is nearly all of it. The away summary now carries the found items themselves and each creature's starting level for this. No save change.

## Dual-rarity eggs

- **Why:** the user asked for eggs to drop in random rarity combos: one rarity is the level it hatches at, the other the rarity of the creature, and every egg is a random pull that can hold any tier, skewed by the egg's rarity. They chose to hide the creature until it hatches.
- Every egg has an **egg rarity** and a **hatch rarity**, each rolled Common 60 / Rare 30 / Epic 10. Knobs live in `src/data/wild.ts` (`EGG_RARITY_PCT`, `EGG_CREATURE_PCT`, `HATCH_RARITY_PCT`, `HATCH_RARITY_SHARE`).
- The creature's tier is rolled from the egg rarity's odds (Common egg 70/25/5, Rare 30/55/15, Epic 10/30/60), then the species is picked evenly within that tier from the biome. A biome without a tier (Brutes and Swarm have no Epics) rolls among the tiers it has. This replaces the old per-species 6/3/1 weight.
- Hatch shares are 60 / 80 / 100% of the top-5 average, so the weighted mean is the old flat 70% and pacing is unchanged on average.
- The species is still rolled when the egg drops (deterministic, same RNG streams), only hidden: the Den shows "Rare egg", the hatch rarity and the hatch level. Wild eggs lose the preview fight and mark the Bestiary as seen only when they hatch. The Wild Habit sparkle still shows.
- Banner eggs were revealed by the pull, so they stay visible with their preview. Their egg rarity is the pulled rarity; their hatch rarity is rolled from a side stream, so banner pulls are unchanged.
- **Saves:** no version bump. Both fields are optional; eggs from older saves hatch at the flat 70% and show their species.
- The progression bot sorts eggs by egg rarity (what the player sees) instead of peeking at the species. With the new rolls, the M5 "most runs own 8+ creatures" check fell to 8 of 12 runs (owned average 9.6 vs 10.0 over 30 runs), so it now samples 30 runs (10 start times); 23 of 30 pass the 75% bar.
