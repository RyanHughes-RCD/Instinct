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
