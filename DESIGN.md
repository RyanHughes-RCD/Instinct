# Instinct — design doc

Dec 13, 2026 · @Ryan

## Overview and build instructions

Instinct is a mobile-first idle creature-collecting game. You never control a battle. You teach each creature an ordered list of **habits** (if-this-then-that rules), place a small party on a 3×3 battle grid, and watch them fight on their own like a raid you've scripted in advance. This doc is the full spec for an MVP web app hosted on GitHub Pages.

**Instructions for Claude (the builder):**

1. Build a static single-page web app with no backend. It must run from GitHub Pages (`https://<user>.github.io/<repo>/`), so use relative asset paths.
2. Stack: **Vite + TypeScript**, vanilla DOM or Preact for UI, HTML Canvas for the battle view. No heavy game engine.
3. Deploy with a GitHub Actions workflow that builds and publishes `dist/` to Pages on every push to `main`.
4. Mobile first: design for a 390×844 portrait viewport, touch input, tap targets of at least 44 px. It must also work on desktop.
5. The battle simulation must be **pure and deterministic**: same team, same enemy and same seed always gives the same result. Keep it in its own module with no DOM access, so it can run headless for offline progress and replays.
6. All game content (creatures, moves, chips, floors) lives in JSON-like TypeScript data files, not hard-coded in logic.
7. Save to `localStorage` with a versioned schema. Include export/import of the save as a text string.
8. Art: placeholder pixel sprites are fine. Use 32×32 sprites scaled up with `image-rendering: pixelated`. Colored shapes with a letter are acceptable for the first milestone.
9. Build in the milestone order at the end of this doc. Each milestone should be playable before moving on.
10. Write unit tests (Vitest) for the simulator, habit evaluation and save migration.

## Core loop and player fantasy

The player is a tamer who teaches creatures habits and then lets go. Skill shows in how well the team thinks without you. The loop is: **build → send → return → debug → rebuild**.

1. **Build:** pick 2–5 creatures from the Den, place them on the grid, order their habits, assign Signals.
2. **Send:** choose an expedition (type, difficulty, boss) and start it. It simulates while the app is open or closed.
3. **Return:** collect loot, chips and eggs. See how far the party got.
4. **Debug:** open the replay of the fight that wiped the team. Find which habit fired wrong.
5. **Rebuild:** edit habits, re-simulate from the failure point, send them back up.

Session target: 2–5 minutes of check-in, several times a day. A deeper 15-minute session spent tuning a team should feel rewarding, not required.

## Battle system

Battles are tick-based and fully automatic, on two facing grids. A battle ends when one side has no standing creatures, or after 300 ticks (a timeout counts as a loss for the player).

### The grid and party size

Each side fights on a grid of **rows** (Front, Center, Back) and **columns** (Left, Middle, Right). The player places creatures on cells before an expedition. Empty cells are allowed and matter for positioning.

| Unlock | Party size (max deployed) | Grid | How it's unlocked |
| --- | --- | --- | --- |
| Start | 2 | 3×3 | — |
| Tamer rank 3 | 3 | 3×3 | First Veteran boss clear |
| Tamer rank 5 | 3 | 3×4 (adds a Flank column) | Rank |
| Tamer rank 7 | 4 | 3×4 | First Heroic boss clear |
| Tamer rank 10 | 5 (hard cap) | 3×4 (hard cap) | First Mythic boss clear |

The hard caps are deliberate. The collection should always be far larger than the deployed party (a late-game player owns 30–50 creatures and fields 5), so most creatures live in the Den. Expeditions can also set a **lower** party cap, such as Duo expeditions limited to 2 creatures, so small-team play stays relevant all game.

**Positioning rules:**

- **Melee** moves target the enemy's frontmost occupied row and prefer the same column as the attacker, then the nearest column.
- **Ranged** moves can target any cell.
- **Row modifiers:** Front takes normal damage. Center takes 10% less. Back takes 25% less but can only use ranged moves and supports.
- **Area shapes:** moves have a shape: Single, Row (all enemies in one row), Column (all enemies in one column, front to back), Splash (one cell plus orthogonal neighbours) or All.
- **Adjacency:** auras and some passives (for example, the Warden's shield) affect orthogonally adjacent allies only.
- **Swap** moves the creature to any empty cell or trades places with an adjacent ally.
- **Large bosses** occupy 2 or 4 cells (for example, 2×2) and count as being in every row they cover.

### Stats and turn order

Stats are HP, ATK, MAG, DEF and SPD (all integers). Role baselines are in the Role design section. Stats grow 6% per level, rounded down, up to level 30 in the MVP.

Every tick, each living creature adds its SPD to a charge meter. At 100 it acts, and the meter drops by 100. Ties resolve by higher SPD, then row (Front first), then column (Left first), then the player's side first. When a creature acts, it evaluates its habits (see the Habit system) and performs the first match, or its default move if none match.

### Damage

```latex
\text{damage} = \max\left(1,\ \left\lfloor \text{power} \cdot \frac{\text{ATK or MAG}}{\text{ATK or MAG} + \text{DEF}_{target}} \cdot \text{typeMult} \cdot \text{rowMult} \cdot \text{variance} \right\rfloor\right)
```

Variance is a seeded random value between 0.9 and 1.1. Area moves deal 60% to each target hit. Heals use power × MAG / 10 with no defense.

**Elements** (a simple wheel, separate from family): Ember beats Moss, Moss beats Tide, Tide beats Ember. Stone and Bone are neutral. Stone takes 0.75× from physical moves; Bone takes 0.75× from elemental moves but 1.5× from Radiant. Super effective = 1.5×, resisted = 0.67×.

### Statuses

Statuses are unlocked gradually (see the Unlock track). Each lasts a set number of the affected creature's turns.

| Status | Effect | Duration |
| --- | --- | --- |
| Guarding | Takes 50% damage until its next turn | 1 turn |
| Taunting | Enemy single-target attacks must target this creature | 2 turns |
| Shielded | Absorbs the next X damage | until broken |
| Burned | Takes 6% max HP at the start of its turn | 3 turns |
| Poisoned | Takes 4% max HP per turn, stacking up to 3 times | 4 turns |
| Rooted | Cannot Swap; SPD −30% | 2 turns |
| Stunned | Skips its next action | 1 turn |
| Silenced | Cannot emit Signals; ignores habits that check Signals | 2 turns |
| Charging | Locked into a multi-turn move; can be interrupted | 2–3 turns |
| Sunder (boss debuff) | +15% damage taken per stack; stacks on the creature a boss hits | until Taunt swap |
| Doom (boss debuff) | Dies when the timer ends unless Cleansed | 3 turns |
| Exposed (boss state) | Takes +50% damage | 2 turns |

**Randomness.** All randomness uses a seeded PRNG (mulberry32 or similar) created from the battle seed. Never call `Math.random()` in the simulator.

### Auto-attacks, abilities and spellpower (M8)

Combat works like a WoW raid: **auto-attacks do most of the damage, and abilities are the cooldown-style moments you plan around.** The resource is **spellpower (SP)**, and it lasts the whole expedition, not one fight. Spending it on every trash pull leaves nothing for the boss; saving it for the right moment is the skill.

**Auto-attack.** Every species has one auto-attack (its `auto` move, or its first move if `auto` isn't set). It costs nothing and is what a creature does on any turn where no habit fires. Auto-attacks follow the normal rules (melee reach, Back-row limits, Taunt redirects). Every support's auto-attack is ranged, so a Back-row healer still contributes.

**Abilities.** Everything else a creature can do is an ability: its signature move(s) and the shared actions its role allows (Taunt, Shield, Interrupt, Cleanse). Abilities fire only through habits. Each has an SP cost:

| Action | SP cost |
| --- | --- |
| Auto-attack; also an auto-attack aimed by a habit at another target | 0 |
| Guard, Swap, Wait, Emit Signal | 0 |
| Taunt, Shield, Interrupt, Cleanse | 1 |
| Single-target signature (a heal, a status, a hit) | 1–2 |
| Row, Column, Splash and All signatures | 3 |
| Charged signatures (Inferno, Glacier Lance) | 3–4 |

The exact cost lives on each move (`sp` in `moves.ts`). A habit whose ability costs more SP than the creature has is skipped, with the reason in the log (*"needs 3 SP, has 1"*), and the list falls through to the next habit, then to the auto-attack. Charged moves pay when they start, and an Interrupt doesn't refund.

**Spell capacity (SC)** is a stat. It sets a creature's maximum SP:

- **Base by sub-role:** Bulwark 6, Brawler 6, Warden 7, Striker 6, Caster 10, Skirmisher 6, Mender 16, Hexer 9, Tactician 9. Species may differ by ±2.
- **Level:** +1 at levels 5, 10, 15, 20, 25 and 30.
- **Attunement (Den, Seeds):** +1 per rank, 5 ranks, costing 150 × next rank Seeds. This is the upgrade knob for a creature you rely on.
- **Gear (M9):** trinkets and some legendaries add SC.

**Spending and replenishing over an expedition:**

| When | SP |
| --- | --- |
| Expedition start, and each new auto-repeat run | Full |
| After each won encounter | +1 to every standing creature |
| Rest stop (encounter 4) | +50% of SC |
| Abilities and passives that restore SP | See species passives (Driplet, Wispwick, Cogscarab, Stormote and others) |
| A creature that faints | Keeps its SP; revived at the Rest stop with it |

There is no SP regeneration inside a fight. **Enemies and bosses have unlimited SP**: their scripts are the threat, not their resources.

**New condition:** `self_sp_at_least N` (*"My SP ≥ N"*, 1–10, unlocked at stage 1). It's how a player writes "only cast Inferno if I can still afford it on the boss", for example *boss\_present → boss → Inferno* above *self\_sp\_at\_least 6 → lowest\_hp\_enemy → Inferno*.

**Why this shape:** the habit list stays the brain, but every habit now has a price. A good team keeps cheap utility (Taunt, Cleanse, Interrupt) ready, auto-attacks through trash and dumps its big abilities on the boss. A team that writes *always → Inferno* clears the first three fights fast and then has nothing left.

## Habit system

A habit is **Condition → Target → Action**, and it reads like a raid instruction: *"When an ally drops below 25% HP, Taunt the enemy Frontline."* Each creature has an ordered list of habits, limited by its habit slots (2–6). When it acts, it checks habits top to bottom and performs the **first habit whose condition is true and whose target exists**. Skipped habits cost nothing.

```ts
type Habit = {
  condition: ConditionId;       // e.g. "ally_hp_below"
  param?: number | string;      // e.g. 25 (percent), a status id, or a Signal id
  target: TargetId;             // e.g. "enemy_frontline"
  action: ActionId;             // an unlocked action this creature is allowed to use
  enabled: boolean;
};
```

**Three separate unlock pools.** Conditions, targets and actions are all unlocked gradually and account-wide. A new unlock is immediately usable by any creature whose role allows it (see "Who can use what" below). Example: the player clears the first Veteran boss and unlocks the **Taunt** action and the **Frontline** target in the same drop. They open their Brawler's habits and write *ally\_hp\_below 25 → Frontline → Taunt*. From then on, whenever any ally falls below 25%, the Brawler pulls every enemy on the enemy front row onto itself.

**Conditions (full set; the Unlock track says when each arrives):**

| Id | Reads as | Param |
| --- | --- | --- |
| always | Always | — |
| self\_hp\_below | My HP < X% | 10–90, step 5 |
| ally\_hp\_below | Any ally's HP < X% | 10–90 |
| enemy\_hp\_below | Any enemy's HP < X% | 10–90 |
| first\_turn | It's my first turn | — |
| turn\_multiple | My turn number is a multiple of N | 2–5 |
| ally\_fainted | An ally has fainted | — |
| ally\_has\_status | An ally has status S | status |
| enemy\_has\_status | An enemy has status S | status |
| self\_no\_status | I don't have status S | status |
| enemy\_charging | An enemy is Charging | — |
| boss\_present | A boss is in the fight | — |
| sunder\_at\_least | Another ally (not me) has N+ Sunder stacks | 1–5 |
| enemies\_at\_least | N or more enemies standing | 1–5 |
| enemies\_in\_row | N or more enemies share a row | 2–4 |
| heard\_signal | Signal S was emitted since my last turn | Signal |
| self\_sp\_at\_least | My SP ≥ N (M8) | 1–10 |

**Targets:**

| Id | Selects | Kind |
| --- | --- | --- |
| self | Itself | ally |
| nearest\_enemy | Melee-reachable enemy closest to its column | enemy |
| enemy\_frontline | Every enemy in the enemy's frontmost occupied row | enemy group |
| enemy\_backline | Every enemy in the enemy's rearmost occupied row | enemy group |
| lowest\_hp\_enemy | Enemy with the lowest HP % | enemy |
| highest\_threat\_enemy | Enemy with the highest ATK or MAG | enemy |
| charging\_enemy | An enemy that is Charging | enemy |
| boss | The boss | enemy |
| last\_attacker | Whoever last damaged this creature | enemy |
| lowest\_hp\_ally | Ally with the lowest HP % | ally |
| ally\_with\_status | First ally with the status named in the condition | ally |
| adjacent\_allies | Orthogonally adjacent allies | ally group |
| all\_allies | Every ally | ally group |
| signal\_sender | The ally who emitted the Signal | ally |

When an action has a single-target shape but the target is a group, the action picks the group member nearest its column. Taunt on a group applies to every enemy in it.

**Actions** are the moves a creature knows plus shared actions unlocked over time: Guard, Swap, Wait (skip, keep 50 charge), Taunt, Shield, Interrupt (cancels a Charging move), Cleanse (removes one negative status), Emit Signal.

**Who can use what.** Shared actions are gated by role so that roles stay distinct:

| Action | Tank | Damage | Support |
| --- | --- | --- | --- |
| Guard, Swap, Wait | Yes | Yes | Yes |
| Taunt | Yes | — | — |
| Shield | Warden only | — | Yes |
| Interrupt | Yes | Skirmisher only | Hexer only |
| Cleanse | — | — | Yes |
| Emit Signal | Yes | Yes | Yes |

**Validation:** the editor greys out invalid combinations (a heal on an enemy target, Taunt on an ally, a melee move from the Back row) and shows each ability's SP cost. Conditions are evaluated against the battle state when the creature acts. If no habit fires, the creature auto-attacks nearest\_enemy, and the log notes `"no habit matched → auto-attack"`.

### Unlock track

New mechanics arrive in a fixed order, so each one gets taught before the next. Unlocks come from tamer rank and first-time boss clears.

| Stage | Unlocked by | Conditions | Targets | Actions and effects |
| --- | --- | --- | --- | --- |
| 1. Basics | Start | always, self\_hp\_below, self\_sp\_at\_least | self, nearest\_enemy | Damage moves, Guard |
| 2. Healing | Novice boss | ally\_hp\_below, first\_turn | lowest\_hp\_ally, lowest\_hp\_enemy | Heal moves, Swap |
| 3. Threat | Veteran boss | enemy\_hp\_below, ally\_fainted | enemy\_frontline, last\_attacker | Taunt, Row and Column area shapes |
| 4. Afflictions | Tamer rank 4 | enemy\_has\_status, ally\_has\_status | ally\_with\_status, highest\_threat\_enemy | Burned, Poisoned, Rooted, Cleanse |
| 5. Protection | Tamer rank 5 | self\_no\_status, turn\_multiple | adjacent\_allies, enemy\_backline | Shield, Warden auras, Wait |
| 6. Signals | Tamer rank 6 | heard\_signal | signal\_sender | Emit Signal (2 Signals) |
| 7. Raid mechanics | Heroic boss | enemy\_charging, boss\_present, sunder\_at\_least | charging\_enemy, boss | Interrupt, Stunned, Silenced |
| 8. Mastery | Tamer rank 8–10 | enemies\_at\_least, enemies\_in\_row, compound AND chips | all\_allies | Splash and All shapes, 4 Signals, Doom-cleanse |

Creature moves follow the same gate: a move whose effect type isn't unlocked yet shows as locked on the creature card, so players see what's coming.

## Signals

Signals are how creatures coordinate without player input. A creature emits a Signal as its action, and allies react with the `heard_signal` condition. Signals turn independent bots into a raid.

- **MVP Signals (4):** Rally, Charging, Open, Retreat. They have no built-in effect. They mean whatever the player's habits make them mean.
- **Channels:** Signals unlock at tamer rank 6 with 2 channels (Rally, Charging). All 4 unlock at tamer rank 9. Locked Signals are hidden in the editor.
- **Lifetime:** a Signal counts as heard by each ally until that ally's next turn ends, then it's consumed for that ally.
- **Tactician passive:** emitting a Signal refunds 30 charge, so Tacticians are the natural shot-callers.
- **Counterplay:** Silenced creatures can't emit, and some bosses silence the whole party.

**Worked example: the called shot (3 creatures, after rank 6).**

| Creature | Cell | Habit 1 | Habit 2 |
| --- | --- | --- | --- |
| Emberwyrm (Caster) | Back-Middle | turn\_multiple 3 → self → Emit Charging | always → lowest\_hp\_enemy → Inferno (2-turn charge, Column shape) |
| Bramblehorn (Brawler) | Front-Middle | heard\_signal Charging → enemy\_frontline → Taunt | always → nearest\_enemy → Horn Jab |
| Sporeling (Mender) | Center-Left | ally\_has\_status Taunting → ally\_with\_status → Mend | ally\_hp\_below 40 → lowest\_hp\_ally → Mend |

The wyrm calls its shot, the tank pulls the enemy front row off it, and the healer keeps the tank up through the burst. Nobody is controlled, but it plays like a coordinated raid pull.

## Role design: lessons from WoW raids and Overwatch

The game should feel like running a WoW raid by yourself: a few precious slots, a clear job for every member, and bosses that test whether the team has the right tools at the right moment. Both reference games solve roster design the same way. They use a small number of fixed roles, give each character an identity within its role, and keep team size tightly limited so each pick matters.

**What WoW raids teach:**

- **Fixed size makes composition matter.** Mythic raids are tuned to exactly 20 players, and Blizzard designs fights around specific classes and specs being present. Instinct keeps deployed parties small (2–5) for the same reason.
- **A stable ratio.** A typical raid runs about two tanks, roughly one healer for every five players, and DPS in the remaining slots. Echo's world-first Mythic Fyrakk kill used 2 tanks, 4 healers and 14 DPS. Encounters here are tuned on a similar assumption: once a party has 3 or more creatures, the expected composition is 1 tank, 1 healer, and the rest damage or utility.
- **Utility coverage over raw numbers.** Raid leaders cover tanks, healers and raid buffs first, then fill the rest with DPS. Here, every boss runs a **mechanic check** (taunt swap, interrupt, cleanse, burst window) that needs a specific action unlocked and placed in the right habit.
- **The tank swap.** WoW's signature mechanic, where a boss stacks a debuff on the active tank and the second tank must taunt off, maps directly onto habits: *ally has Sunder ≥ 3 → Boss → Taunt*.

**What Overwatch teaches:**

- **Three roles, many sub-roles.** Overwatch's 2026 overhaul keeps Tank, Damage and Support but splits each into sub-roles: Tank into Bruiser, Initiator and Stalwart; Damage into Flanker, Recon, Sharpshooter and Specialist; Support into Medic, Survivor and Tactician.
- **One passive per sub-role** gives each character a recognisable identity. For example, Medic heroes heal themselves for 25% of the healing they give to others. Instinct copies this: each creature gets one sub-role passive.
- **Role limits.** Overwatch's standard role queue (1 tank, 2 damage, 2 support in 5v5) prevents degenerate stacks. Here there is no hard lock, but expeditions can impose role rules, such as "no healers" or "two tanks required".

**The resulting design: 3 roles, 9 sub-roles, and a stat-vs-slot budget.**

Every species gets a fixed **power budget**. More habit slots means less budget for raw stats but more speed. Tanks are dumb and durable, and tacticians are fragile and act constantly. This is the "high APM" support or rogue the player orchestrates around.

| Role | Sub-role | Habit slots | HP | ATK/MAG | DEF | SPD | Sub-role passive |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Tank | Bulwark | 2 | 120 | 8 | 16 | 6 | Takes 20% less damage while in the Front row |
| Tank | Brawler | 2–3 | 100 | 12 | 12 | 7 | Heals for 10% of damage dealt |
| Tank | Warden | 3 | 90 | 10 | 12 | 8 | Taunt also grants Shield 10 to adjacent allies |
| Damage | Striker | 2–3 | 70 | 18 | 8 | 9 | +20% damage to targets below 50% HP |
| Damage | Caster | 3–4 | 55 | 18 | 5 | 10 | Charged moves take 1 fewer turn |
| Damage | Skirmisher | 4–5 | 50 | 14 | 5 | 14 | Melee can reach any enemy row; +15% damage to the Back row |
| Support | Mender | 3–4 | 60 | 14 | 7 | 10 | Heals self for 25% of healing given |
| Support | Hexer | 4–5 | 50 | 12 | 6 | 12 | Statuses it applies last 1 extra turn |
| Support | Tactician | 5–6 | 40 | 8 | 5 | 16 | Emitting a Signal refunds 30 charge |

Stats are level-1 baselines for the archetype. Species vary by up to ±15% around them. SPD equals actions per 100 ticks, so a Tactician acts about 2.7× as often as a Bulwark.

**Budget rule for designing new species:** `HP/5 + ATK_or_MAG + DEF + 2×SPD ≈ 64 − 2×slotCap`. More slots means fewer stat points, but the SPD term shifts value toward acting often. The build should include a dev check that warns when a species is more than 10% off this budget.

Sources: [Overwatch sub-roles (Blizzard)](https://overwatch.blizzard.com/en-us/news/24243646) · [Overwatch roles and sub-roles overview](https://theloadout.com/overwatch-2/hero-list) · [Mythic raids tuned to 20 players (Red Bull)](https://www.redbull.com/gb-en/how-to-get-into-mythic-raiding-wow) · [Raid composition ratios](https://epiccarry.com/blogs/?p=46164) · [Echo's Mythic Fyrakk comp (GINX)](https://www.ginx.tv/en/?p=57924)

## Creatures

Every creature has a **role and sub-role** (from Role design), an **element**, a **family** (from Creature families), and traits that shape how it thinks. Stats and habit slots trade off against each other: many-slot creatures are fragile and fast, few-slot creatures are sturdy and simple.

**Thinking traits:**

- **Habit slots:** a creature starts with 2 slots and earns more through Bond, up to its species cap (2–6, set by sub-role).
- **Instinct (some species):** one locked habit pinned to the top of the list. It can't be removed or moved. Players either build around it or exploit it.
- **Temperament:** Loyal (always follows habits), Stubborn (15% chance per turn to ignore habits and use its strongest move; +10% ATK) or Curious (10% chance to try its second matching habit instead of the first; +10% SPD). Rolls use the seeded PRNG.
- **Mind (rare species):** Mimic (one slot copies whichever habit an ally fired most recently), Reader (can use the condition `enemy_next_action_is`), or Echo (can perform a move and emit a Signal in the same turn).
- **Family bond:** 2 creatures of the same family in the deployed party grant a small family bonus (see Creature families). This is the only cross-creature set bonus, to keep composition readable.
- **Evolution:** at level 15. Stats +20%, and one thinking trait changes: +1 slot cap, a new Instinct, or a new Mind. A creature never changes role when it evolves.

**MVP roster (16 species):**

| Species | Family | Element | Sub-role | Slots | Temperament | Instinct or Mind | Moves |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Cragling | Golemforged | Stone | Bulwark | 2 | Stubborn | Instinct: first\_turn → self → Guard | Rock Slam, Harden |
| Bramblehorn | Wildfang | Moss | Brawler | 3 | Loyal | — | Horn Jab, Thorn Hide |
| Ossuary Hound | Bonebound | Bone | Warden | 3 | Loyal | — | Bone Bite, Marrow Ward (Shield 15) |
| Pyrrhox | Wildfang | Ember | Striker | 2 | Stubborn | Instinct: ally\_fainted → nearest\_enemy → Blaze Rush | Blaze Rush, Claw |
| Riptusk | Deepborn | Tide | Striker | 3 | Curious | — | Gore, Undertow |
| Mimicrate | Oddities | Stone | Striker | 3 | Curious | Mind: Mimic | Chomp, Lure Snap |
| Emberwyrm | Wyrmkin | Ember | Caster | 4 | Loyal | — | Flame Spit, Inferno (2-turn, Column) |
| Grimskull | Bonebound | Bone | Caster | 3 | Stubborn | — | Hex Bolt, Soul Flare (Row, strips 1 buff) |
| Mantiss | Chitin | Moss | Skirmisher | 5 | Curious | — | Scythe Dash, Backline Pounce |
| Cindermite | Chitin | Ember | Skirmisher | 4 | Curious | — | Singe (Burned), Spark |
| Sporeling | Mycelial | Moss | Mender | 4 | Loyal | — | Mend, Spore Cloud (Poisoned, Splash) |
| Driplet | Elemental | Tide | Mender | 3 | Loyal | — | Bubble (Shield 20), Soothing Splash (heal, Row) |
| Thornvine | Mycelial | Moss | Hexer | 4 | Curious | — | Root Snare (Rooted), Lash |
| Hushfin | Deepborn | Tide | Hexer | 5 | Loyal | Mind: Reader | Mute Wave (Silenced), Ink Cloud |
| Wispwick | Fae | Ember | Tactician | 6 | Loyal | — | Flicker (Radiant), Lantern Call (+30 charge to an ally) |
| Echobat | Wildfang | Stone | Tactician | 6 | Loyal | Mind: Echo | Screech (Interrupt), Rally Cry (+15% ATK to allies, 2 turns) |

### Species passives (M8)

Every species has **one passive of its own**, on top of its sub-role passive. Sub-role passives say what job a creature does; species passives say what makes this one different from the others with the same job. They're built from a small set of effect types in data (`passive` on the species), so new species can mix them, but no two species share the same passive. Evolution keeps the passive.

| Species | Passive | Effect |
| --- | --- | --- |
| Cragling | Bedrock | Starts each fight with Shield equal to 15% of max HP |
| Bramblehorn | Bramble Coat | Starts each fight Thorned for 3 turns |
| Ossuary Hound | Loyal Bones | When an ally faints, gains 2 SP and 40 charge |
| Geodeshell | Crystal Lattice | Its Shields are 30% stronger |
| Magmoss | Molten Core | Heals 3% of max HP at the start of each of its turns |
| Kettlebrute | Scalding | Auto-attacks have a 25% chance to Burn |
| Krakling | Ink Reserve | Every 4th hit it takes restores 1 SP |
| Ribcrab | Calcified | Immune to Poisoned |
| Moldmaw | Rot Feeder | +25% damage to Poisoned targets |
| Pyrrhox | Wildfire | Every 3rd auto-attack deals ×1.6 damage |
| Riptusk | Bloodwake | +15% damage to bosses |
| Mimicrate | Hoarder | A killing blow restores 2 SP |
| Emberwyrm | Kindled | Its first ability each fight costs no SP |
| Grimskull | Spite | +25% damage while below 40% HP |
| Mantiss | Ambush | Starts each fight with +60 charge |
| Cindermite | Kindling | +25% damage to Burned targets |
| Frostdrake | Frostbite | Auto-attacks have a 15% chance to Root |
| Thunderwyvern | Tailwind | Using an ability refunds 30 charge |
| Vertebrake | Spine Snap | Every 4th auto-attack deals ×2 damage |
| Stormote | Static Build | Every 4th auto-attack restores 1 SP to itself |
| Sporeling | Fertile | Its heals are 20% stronger |
| Driplet | Wellspring | Every 3rd auto-attack restores 1 SP to the ally with the lowest SP % |
| Thornvine | Nettles | Auto-attacks have a 20% chance to Poison |
| Hushfin | Deep Calm | Immune to Silenced |
| Wispwick | Lantern Oil | Its first 2 Signals each fight restore 1 SP to every other ally |
| Echobat | Sonar | Immune to Stunned |
| Cogscarab | Wind-Up | Gains 1 SP at the start of each fight |
| Glowcap Snail | Thick Shell | Takes 10% less damage |
| Lunamoth | Moon Dust | Auto-attacks heal the lowest-HP ally for 30% of the damage dealt |
| Glassfly | Glare | Auto-attacks have a 10% chance to Stun |
| Lunahare | Second Wind | Once per fight, when an ally drops below 30% HP, heals it (power 10) |
| Kitsuneko | Foxfire Eyes | +20% damage to Back-row targets |

The SP-restoring passives (Krakling, Mimicrate, Stormote, Driplet, Wispwick, Cogscarab, Ossuary Hound) are the "replenish with abilities" lever: a long run goes further with one of them in the party, which gives them a reason to be picked over a stronger-looking creature.

**Starting party:** the player picks one starter: Emberwyrm (Caster), Sporeling (Mender) or Mantiss (Skirmisher). Cragling (Bulwark) joins after the tutorial fight, giving the classic 2-creature start of one tank plus one choice.

## Creature families

The collection is classic fantasy bestiary with no humans or humanoids. The one exception is bones: skeletal beasts, floating skulls and spirit lights are fair game. Ten families give the Den visual variety, and each family leans toward certain roles without being locked to them, so every family has at least one tank, damage and support species over time.

| Family | The vibe | Leans toward | Example creatures | Family bond (2 deployed) |
| --- | --- | --- | --- | --- |
| **Wyrmkin** | Dragons from hatchling to hydra: wyrmlings, drakes, wyverns, amphipteres, a multi-headed hydra that takes up 2 grid cells | Caster, Striker | Emberwyrm, Frostdrake, Thunderwyvern, Hydrake | +10% damage on charged moves |
| **Golemforged** | Living stone, crystal and clockwork: rubble golems, geode tortoises, brass beetles, a walking anvil | Bulwark, Warden | Cragling, Geodeshell, Cogscarab, Anvilisk | +8% DEF to the whole party |
| **Bonebound** | The undead, minus people: skeletal hounds, floating skulls, bone serpents, a ribcage crab, ghost lanterns | Warden, Caster, Hexer | Ossuary Hound, Grimskull, Vertebrake, Ribcrab | First creature to faint revives once at 20% HP |
| **Mycelial** | Fungus and rot: puffball critters, glowing toadstool snails, a lichen-covered boar, vine knots | Mender, Hexer | Sporeling, Thornvine, Glowcap Snail, Moldmaw | Poisons and Roots last +1 turn |
| **Wildfang** | Mythic beasts: dire wolves, owlbears, griffins, horned stags, cave bats, basilisks | Brawler, Striker, Tactician | Bramblehorn, Pyrrhox, Echobat, Griffawn, Basilurk | +10% SPD for the first 3 turns |
| **Chitin** | Giant fantasy insects: mantises, scarabs, moon moths, crystal-winged dragonflies | Skirmisher, Tactician | Mantiss, Cindermite, Lunamoth, Glassfly | +15% damage to Back-row targets |
| **Elemental** | Slimes and motes: tide slimes, ember sprites, storm wisps, a lava blob that splits | Mender, Caster | Driplet, Magmoss, Stormote, Splitlava | Elemental type advantage becomes 1.6× instead of 1.5× |
| **Deepborn** | Abyssal sea things: krakenlings, anglerfish, armored eels, a coral turtle | Hexer, Striker, Bulwark | Hushfin, Riptusk, Krakling, Coralback | Silence and Stun last +1 turn |
| **Fae** | Fairy-world creatures that aren't people: will-o'-wisps, kitsune foxes, moon hares, mushroom-ring sprites shaped like lanterns | Tactician, Mender | Wispwick, Kitsuneko, Lunahare | Signals refund an extra 10 charge |
| **Oddities** | Haunted objects and mimics: treasure-chest mimics, living spellbooks, a cauldron with legs, a tea-kettle golem | Striker, Tactician, oddballs with Minds | Mimicrate, Grimoireling, Cauldrake, Kettlebrute | Mimic and Echo minds trigger twice per battle for free |

**Collection design goals:**

- **Roughly 8–12 species per family at full release**, about 100 total, with 16 in the MVP.
- **Every species reads at a glance as its role:** tanks are wide and heavy (golems, turtles, armored beasts), skirmishers are thin and spiky (mantises, wolves), tacticians are small and glowy (wisps, bats, moths). This helps players scan the Den.
- **Elements cross families**, so a Bonebound team can still cover Ember, Tide and Moss. Families decide look and bond; elements decide matchups.
- **Evolution keeps the silhouette and adds drama:** a wyrmling grows wings and horns, a skull gains a crown of floating bones, a sporeling becomes a towering toadstool.
- **Rare variants:** shiny palettes plus the chance of a Wild Habit (see Chips), so a rare catch is both prettier and smarter.

## Why collect and swap creatures

The collection has to stay useful after the first good team forms. The core rule is that **no creature is strictly better than another**: every species is a sidegrade, picked for fit with an expedition, a boss, a grid layout or the rest of the party. This section gathers every reason to catch, try and rotate creatures in one place, including several that are new in this section.

### Every lever at a glance

| Lever | What it pushes the player to do | Defined in |
| --- | --- | --- |
| Enemy types | Rebuild per expedition: AoE for Swarm, Interrupts for Arcanists, Cleanse and Radiant for Undead | Expeditions and bosses |
| Boss mechanic checks | Bring the specific roles that can answer each boss (see the matrix below) | Expeditions and bosses |
| Role-gated actions | Only Tanks Taunt, only Supports Cleanse, so mechanics can't all live on one favourite creature | Habit system |
| Party caps and Duo mode | Keep strong 2-creature pairs as well as full raids | Battle system, Expeditions |
| Element wheel | Swap creatures to win matchups against each biome's leaning element | Battle system |
| Grid shapes and positions | Value Column hitters vs Row hitters vs single-target, depending on how enemies line up | Battle system |
| Family bonds | Pair creatures from the same family, which pulls in new catches from a family you already use | Creature families |
| Thinking traits | Choose between reliable (Loyal) and swingy (Stubborn) creatures; build around Instincts and Minds | Creatures |
| Unlock track | Old creatures get better when their locked moves unlock, so the bench is worth revisiting | Habit system |
| Wild Habits | Catch duplicates and rare variants for knowledge, then extract or keep | Unlocks, catching and extraction |
| Evolution | Invest in a creature to change how it thinks, not just its stats | Creatures |
| Weekly affixes | Rotate away from the usual team when Crumbling or Warded changes the math | Expeditions and bosses |
| Den stations | Give benched creatures value (training, bonding, scouting with same-family bonus) | The Den |
| **Rarity means complexity** (new) | Chase rarer creatures for new mechanics, not bigger numbers | Below |
| **Signature effects** (new) | Find the one creature that does a specific trick | Below |
| **Cheap to try** (new) | Remove the cost of trying a new catch | Below |
| **Collection rewards** (new) | Reward breadth: catching every species and using many | Below |
| **Weekly bounties** (new) | Nudge players toward creatures they've been ignoring | Below |

### Rarity means complexity, not power

All rarities follow the same stat-vs-slot budget. Rarer creatures are more *interesting*, not stronger.

| Rarity | What it adds | MVP examples |
| --- | --- | --- |
| Common | One clear job, simple moves; at most a simple Instinct | Cragling, Bramblehorn, Riptusk, Sporeling, Driplet, Cindermite |
| Rare | A signature effect, and an Instinct or an unusual temperament | Ossuary Hound, Pyrrhox, Emberwyrm, Grimskull, Mantiss, Thornvine, Wispwick |
| Epic | A Mind (Mimic, Reader or Echo) that changes how habits work | Mimicrate, Hushfin, Echobat |

Commons stay useful all game as dependable, easy-to-script picks. A Common with good habits should beat a badly scripted Epic.

### Signature effects

Every species has **one signature**: a move or passive effect no other species in its sub-role has. The signature is the main answer to "why this Rare over that one". The signature is the second move in each roster entry. Examples:

- **Emberwyrm, Inferno:** a 2-turn charge that hits a whole Column. Strong against 2×2 bosses and stacked columns.
- **Grimskull, Soul Flare:** an instant Row hit that also strips one buff from each target. Strong against Constructs' shields and Tricksters' stolen buffs.
- **Mantiss, Backline Pounce:** jumps to the enemy Back row, hits, then returns. The best answer to fragile Arcanist casters.
- **Mimicrate, Lure Snap:** pulls a Back-row enemy into the Front row, where melee allies can reach it.
- **Wispwick, Lantern Call:** gives an ally +30 charge, so another creature acts sooner. Builds combos around one big hitter.

**Example choice: two Rare Casters.**

|  | Emberwyrm | Grimskull |
| --- | --- | --- |
| Element | Ember | Bone |
| Habit slots | 4 | 3 |
| Temperament | Loyal (reliable) | Stubborn (+10% ATK, sometimes ignores habits) |
| Signature | Inferno: 2-turn Column charge | Soul Flare: instant Row hit, strips buffs |
| Family bond | Wyrmkin: +10% charged-move damage | Bonebound: first to faint revives once |
| Best into | Brutes, Ironhide Behemoth (2×2), Swarm columns | Swarm rows, Constructs, Tricksters |
| Weak into | Arcanists (the charge gets punished; needs a tank to cover it) | Undead (no Radiant; Bone is neutral against them) |

Neither is better. Each is the clear pick for some expeditions and the wrong pick for others.

**Balance check:** a dev tool sims every Rare and Epic against every expedition type. Each one must be a top-3 pick for its sub-role in at least one type, and no species may be top-3 in more than three. That keeps every Rare relevant somewhere and stops any one creature dominating.

### Cheap to try

A new catch shouldn't feel like a 2-hour grind before it's usable.

- **Catch-up levels:** eggs hatch at a share of the average level of the player's top 5 creatures (minimum the egg's base level). The share is set by the egg's hatch rarity: Common 60%, Rare 80%, Epic 100% (70% on average).
- **Habit templates:** the player can save a habit list as a template per sub-role and paste it onto any creature of that sub-role in one tap. Missing slots and locked parts are skipped and flagged.
- **Starter Bond:** new catches hatch at Bond 1 (3 habit slots, or the species cap if lower).
- **Trial run:** from the creature card, "Try in party" runs a free preview of the last expedition fight with the new creature swapped in, using the re-sim tools from Replay. The player sees whether it helps before committing.

### Collection rewards

- **Bestiary:** a page per species. It fills in with lore, sprite and habit hints when the species is first seen in the wild, and completes on first catch. First catch gives Seeds plus tamer XP.
- **Species mastery (3 stars):** win 10 fights with it, clear a boss with it in the party, and clear a Heroic expedition with it. Each star gives a cosmetic palette or Den decoration, plus a small bonus Bond XP rate for that species. No stat power.
- **Family completion:** catching every species in a family unlocks a Den decoration and +1 slot on one Den station.
- **Hidden variants:** rare palette swaps (about 1 in 100) are cosmetic only but always carry a Wild Habit, so they're worth catching for knowledge as well as looks.

### Weekly bounties

Each week, the Map shows 3 bounties alongside the affix, such as "Clear Undead Veteran with 2 Bonebound creatures", "Win a Swarm boss with no Tank" or "Clear any Heroic with a Common-only party". Bounties pay Seeds and eggs from the featured family. They rotate through families and roles so that every species gets a turn in the spotlight.

### Boss coverage matrix

Which creatures answer each boss. A player who only levels one favourite team hits a wall here, which is intended.

| Boss | Needs | Creatures that answer it | Creatures that struggle |
| --- | --- | --- | --- |
| Ironhide Behemoth (Brutes) | Two tanks with a Taunt swap; sustained healing | Cragling + Bramblehorn or Ossuary Hound; Sporeling | Parties with only one tank; fragile Tacticians in Front |
| Broodmother (Swarm) | Row and Splash damage | Grimskull, Sporeling (Splash poison), Driplet (Row heal) | Single-target Strikers like Pyrrhox |
| Starwyrm Oracle (Arcanists) | Interrupt on a Back-row charger | Mantiss, Echobat (Screech), Hushfin, any Tank | Slow casters that need cover, like Emberwyrm |
| Archskull (Undead) | Cleanse Doom; Radiant damage | Sporeling, Driplet, Wispwick (Radiant) | Bonebound creatures (no Radiant), Supports without Cleanse unlocked |
| Bastion Engine (Constructs) | Burst timed with a Signal; shield breaking | Wispwick or Echobat calling the shot; Emberwyrm, Grimskull | Teams without Signals; slow single-hit attackers |
| The Tangler (Tricksters) | Habit lists that still work when reordered; Loyal creatures | Low-slot Loyal creatures, Mimicrate (Mimic slot), Hushfin (Reader) | Curious creatures and long, order-dependent scripts |

## Unlocks, catching and extraction

Conditions, targets and actions are **account-wide unlocks**. Most arrive on the fixed Unlock track (see Habit system), so the game teaches one mechanic at a time. A smaller set of extras come from loot and catching, so exploring still pays off.

**Unlock sources:**

- **Unlock track:** the core set, from tamer rank and first boss clears at each difficulty.
- **Compound chips (Epic):** a condition pair joined with AND, for example *ally\_has\_status Taunting AND ally\_hp\_below 50*. Each is a specific pair, dropped by Heroic and Mythic bosses.
- **Param upgrades:** finer thresholds (step 5 instead of step 10) and wider ranges, from the Unlock Shop (costs Seeds).
- **Wild Habits:** extracted from caught creatures (below). This is the only way to get a few rare conditions early.

**Catching:**

- Each expedition type has its own wild biome with 4–6 species. After an encounter, there's a 15% chance (25% on boss floors) that a wild creature appears as a catchable egg.
- **Dual-rarity eggs:** every egg drops with two random rarities. Its **egg rarity** (Common 60% · Rare 30% · Epic 10%) skews the creature inside, which can be any tier the biome has (Common egg 70/25/5 Common/Rare/Epic, Rare egg 30/55/15, Epic egg 10/30/60). Its **hatch rarity** (Common 60% · Rare 30% · Epic 10%) sets the hatch level (see Catch-up levels). The creature stays hidden until it hatches, so wild eggs have no preview fight; banner eggs are already revealed by the pull.
- Wild creatures run their own habit lists. Before catching, the player can **watch a short preview fight** that shows those habits in the log. This is how players learn new tactics.
- About 1 in 10 wild creatures carries a **Wild Habit**: a pre-filled habit that may use a condition, target or action the player hasn't unlocked yet. It shows with a sparkle.

**Extraction:**

- Extracting a Wild Habit unlocks its pieces account-wide.
- The cost: the creature permanently loses 1 slot (minimum 2) and its Bond resets. The player has to choose between keeping the smart creature and spreading its knowledge.

## Expeditions and bosses

The player picks three things before setting off: the **enemy type** (what they'll be facing), the **difficulty** (which sets the party cap and enemy grid), and the **boss**. Different types reward different team compositions, so the player keeps rebuilding from the Den instead of running one team forever.

### Enemy types

| Type | Biome | What they do | What it rewards |
| --- | --- | --- | --- |
| Brutes | Shattered Highlands | 1–2 heavy hitters per fight; hits stack Sunder | Two tanks, taunt swaps, healers |
| Swarm | Hive Hollows | Many weak enemies filling the grid; backups arrive every few turns | Row, Column and Splash damage; enemies\_in\_row habits |
| Arcanists | Starfall Ruins | Fragile backline casters with long Charging spells | Skirmishers, Interrupts, enemy\_backline targeting |
| Undead | Ossuary Depths | Enemies revive once unless finished with Radiant damage; they apply Doom | Cleanse, Radiant damage, focus fire |
| Constructs | Clockwork Vaults | Start Shielded and become Exposed (+50% damage taken) in cycles | Burst timing with Signals, Shield breaking |
| Tricksters | Moonlit Glade | Swap cells, Silence, steal buffs | Redundant habits, Cleanse, Hexers |

The MVP ships Brutes, Swarm, Arcanists and Undead. Constructs and Tricksters come after.

### Difficulties

| Difficulty | Party cap | Enemy grid | Enemies per fight | Enemy levels | First boss clear unlocks |
| --- | --- | --- | --- | --- | --- |
| Novice | 2 | 3×3 | 1–2 | 1–8 | Unlock stage 2 (Healing) |
| Veteran | 3 | 3×3 | 2–3 | 8–15 | Party size 3, Unlock stage 3 (Threat) |
| Heroic | 4 | 3×4 | 3–4 | 15–23 | Party size 4, Unlock stage 7 (Raid mechanics) |
| Mythic | 5 | 3×4 | 4–5 | 23–30 | Party size 5, compound chips |

The player can always bring fewer creatures than the cap, and **Duo** versions of each difficulty cap the party at 2 with enemies scaled down. Mythic adds one random **affix** per week: Frenzied (enemies under 30% HP deal +50% damage), Warded (enemies start with Shield 20), Crumbling (party can't be healed above 80%) or Echoing (enemies use Signals too).

### Expedition structure and idle simulation

- An expedition is **8 encounters plus a boss**. Encounter 4 is a Rest stop that heals 50%. The party doesn't heal between other encounters, so sustain matters.
- Each encounter takes a fixed **90 real seconds** of idle time, whether the app is open or closed. A full expedition is about 13.5 minutes.
- On app open, compute `encountersElapsed = floor((now − startedAt) / 90s)` and simulate them headlessly with the deterministic sim, stopping at a wipe. Offline progress is capped at 8 hours.
- **Auto-repeat is a climb:** the player can queue an expedition to keep going after the boss until a wipe. The first lap is the dungeon as written. Every later lap is a freshly shuffled set of the dungeon's rooms (bosses stay in place) and is tougher than the last: enemies gain a level a lap up to 2 above the difficulty's band, gain 8% HP and power a lap (compounding, no cap), and bring an extra enemy every 3 laps (at most 2). A later lap has a rest stop only 35% of the time, at a random room. HP and SP carry between laps; beating a lap's boss heals standing creatures 50%, and only rest stops revive the fainted. A night left running ends in a wipe after a couple of hours rather than farming the same fights for 8 hours. Numbers live in `CLIMB` (src/data/expeditions.ts).
- Each encounter's seed is `hash(runSeed, encounterIndex)`, so any fight can be replayed exactly. Only the run seed, party snapshot, start time and results are stored; logs are regenerated on demand.
- While the app is open, the current fight plays live at 1×, 2× or 4×.
- **Endless Spire** (unlocks at tamer rank 6): an endless climb with mixed enemy types and a personal-best floor record.

### Dungeons and raids

Runs go somewhere. Each MVP enemy type has a **dungeon**, its lair, walked room by room to its boss. **Raids** chain two dungeons' wings and both their bosses into one longer run. Content lives in `src/data/dungeons.ts`.

| Dungeon | Enemy type | Rooms (fights, rest ☾, boss ★) |
| --- | --- | --- |
| Ironhide Warcamp | Brutes | Palisade Gate, Boar Pens, Raider Tents, ☾ Watchfire, Ram Run, Training Pit, Smithy, War Drums, ★ Behemoth's Hall |
| Hive Hollows | Swarm | Burrow Mouth, Waxworks, Drone Galleries, ☾ Honey Spring, Stinger Nest, Grub Nursery, Royal Jelly Vats, Comb Bridge, ★ Brood Chamber |
| Starfall Observatory | Arcanists | Moonlit Steps, Ward Hall, Orrery, ☾ Quiet Library, Star Chart Vault, Crystal Gallery, Lens Room, Upper Dome, ★ Oracle's Eye |
| Ossuary Crypts | Undead | Crypt Door, Rat Warrens, Bone Gallery, ☾ Chapel Alcove, Hound Kennels, Wisp Lanterns, Charnel Pit, Skull Stair, ★ Archskull's Throne |

Dungeons keep the 9-room shape above, so their tuning is unchanged.

| Raid | Wings | Shape |
| --- | --- | --- |
| The Sunken Ossuary | Swarm → Undead | 3 fights, ★ Broodmother, ☾, 3 fights, ☾, ★ Archskull (10 rooms) |
| Skyforge Bastion | Brutes → Arcanists | 3 fights, ★ Ironhide Behemoth, ☾, 3 fights, ☾, ★ Starwyrm Oracle (10 rooms) |

- Raids run at Veteran, Heroic and Mythic. A raid opens at a difficulty once both wings' bosses have been cleared in their own dungeons at that difficulty.
- Enemy levels climb across all of a run's fights, so the second wing is tougher than the first. Spellpower carries across both bosses, which is the raid's real test.
- Each raid boss counts as a kill of that boss: first clears, Tamer XP, eggs from its biome and the daily Moonstone kills all apply. Raid bosses always roll on the better (Heroic) boss loot table.
- Every dungeon and raid has scene art, shown on its Map card and as the banner on the Run tab.

### Bosses: one mechanic check each

Every boss tests one raid skill, and the fix is always a habit the player can write.

| Type | Boss | Size | Mechanic | The habit that answers it |
| --- | --- | --- | --- | --- |
| Brutes | Ironhide Behemoth | 2×2 | Each hit adds a Sunder stack (+15% damage taken) to its target | Both tanks: *sunder\_at\_least 3 → boss → Taunt* (the tank swap) |
| Swarm | Broodmother | 2×1 | Spawns a full row of 3 broodlings every 3 turns | *enemies\_in\_row 3 → enemy\_frontline → a Row move* |
| Arcanists | Starwyrm Oracle | 1×1, Back row | Charges Cataclysm for 3 turns, which hits every ally for 60% max HP | *enemy\_charging → charging\_enemy → Interrupt* |
| Undead | Archskull | 1×1 | Every 4 turns, puts Doom on the lowest-HP ally | *ally\_has\_status Doom → ally\_with\_status → Cleanse* |
| Constructs | Bastion Engine | 2×2 | Shield 150 that drops for 2 turns every 5 turns (Exposed) | Tactician: *enemy\_has\_status Exposed → self → Emit Open*; damage: *heard\_signal Open → boss → biggest move* |
| Tricksters | The Tangler | 1×1 | On turns 2 and 5, swaps each creature's top two habits | Redundant habit lists that still work when reordered |

At Heroic and Mythic, each boss gains a second mechanic borrowed from another type (for example, the Behemoth also silences on turn 6), so the party needs two answers at once.

## Gear and runes (M9)

Loot is the second team-building puzzle: the party is small, drops are random, and **deciding who gets what** is a real choice, like a raid deciding who gets the trinket.

**Three gear slots per creature:**

| Slot | Main stats (random rolls) | Notes |
| --- | --- | --- |
| Weapon | ATK or MAG, plus one secondary | The only slot with an auto-attack bonus (+% auto-attack damage) |
| Armor | HP or DEF, plus one secondary | Tanks get the most from it |
| Trinket | SPD or Spell capacity, plus one secondary | The main way to add SC besides Attunement |

**Rarity and rolls:** Common (1 stat), Uncommon (2), Rare (3 and one rune socket), Legendary (3, a socket and a unique effect). Stat values scale with item level, which follows the enemy level of the fight that dropped it. Gear has no role lock, so any creature can wear anything, but many rolls only help some creatures (MAG on a physical attacker is wasted). That makes handing out drops a decision.

**Legendaries change how a creature plays**, never just add numbers. Each one is tuned to a sub-role or a mechanic, so the right owner matters. Examples:

- *Tidecaller's Shell* (armor): Taunt also restores 1 SP. A tank that taunts often stops running dry.
- *Ember Heart* (trinket): charged abilities cost 1 less SP. Best on Emberwyrm or Frostdrake.
- *Fang of the Pack* (weapon): auto-attacks hit a Splash at 40%. Turns a Striker into a Swarm answer.
- *Choirstone* (trinket): Signals also give the listener +10 charge.

**Runes** socket into one of a creature's **abilities** (not its auto-attack). A Rare or Legendary item adds one rune socket; the creature can then rune that many of its abilities. Runes drop on their own and can be moved freely between creatures.

| Rune | Effect on the socketed ability |
| --- | --- |
| Thrift | −1 SP cost (minimum 1) |
| Echo | 25% chance to fire again at half power for free |
| Spread | Single-target becomes Splash at 60% |
| Linger | Statuses it applies last +1 turn |
| Haste | Refunds 30 charge |
| Siphon | Heals the caster for 15% of the damage dealt |

**Sources:** 15% gear chance per won encounter, a guaranteed item from every boss (Rare or better at Heroic and Mythic), runes from boss chests and scouting, and the gear banner (see Banners). Duplicates and unwanted items salvage into **Dust**, used to reroll one stat line or upgrade an item's level.

**UI:** a Loot tab inside the Den shows unassigned items. Tapping one shows a compare view against every party member's current item in that slot, with a green or red arrow per stat, so the "who gets it" decision is quick on a phone.

## Banners and pulls (M10)

Two banners share one earned currency, **Moonstones**. There is no way to buy Moonstones; they come only from play, so saving up for a big pull is part of the loop.

| Banner | What a pull gives | Rates | Pity |
| --- | --- | --- | --- |
| Creature banner | A creature egg (hatches at catch-up level, Bond 1) | Common 70% · Rare 25% · Epic 5%; the week's featured Epic is half of the Epic rate | Guaranteed Epic by pull 60; the first Epic after a non-featured one is the featured one |
| Gear banner | A gear item or rune | Uncommon 60% · Rare 32% · Legendary 8% (featured Legendary half of that) | Guaranteed Legendary by pull 40 |

- **Cost:** 1 pull = 100 Moonstones; a 10-pull = 900 Moonstones and guarantees at least one Rare. The discount and the guarantee are why players save.
- **Earning:** first boss clear per difficulty (300 / 500 / 800 / 1,200), any boss kill (20–60 by difficulty), weekly bounties (150 each), bestiary first catch (50), species mastery stars (100), Endless Spire records (25 per new floor).
- **Featured rotation:** each banner features one Epic creature or one Legendary per week, shown on the Map next to the weekly affix. Pity counters carry over between weeks, so saving never wastes progress.
- **Duplicates:** a duplicate creature can be kept as a second copy, or released for **Essence**, which pays for Attunement ranks in place of Seeds. Duplicate gear salvages for Dust.
- **Rarity rule still holds:** pulled creatures follow the same stat budget as caught ones. An Epic from a banner is more interesting, not stronger, so banners speed up variety rather than selling power.
- **Wild catching stays** the main source of Commons and Rares; banners are where most players first get Epics and Legendaries.

## The Den: the hub

The Den is a cozy pixel-art grotto where every creature that isn't deployed lives. Because the party is capped at 5 and the collection grows to dozens, the Den is where most creatures spend their time. It needs to feel alive and give benched creatures something useful to do.

**What it looks like:** a side-on scene (mossy cave, roots, a campfire, a hatchery nest). Benched creatures wander around it with idle animations that hint at their personality: Stubborn creatures shove others, Curious ones poke at objects, and same-family creatures cluster together. Tapping a creature opens its card.

**What benched creatures do (idle stations):**

| Station | Slots | Effect |
| --- | --- | --- |
| Training Grounds | 2 → 6 (upgrade with Seeds) | Passive XP: 50% of what the active party earns, split across trainees |
| Bond Hearth | 1 → 3 | Passive Bond XP, so slot unlocks don't require deploying a creature |
| Scouting Board | 1 → 3 | Send 1–2 benched creatures on a 1, 4 or 8 hour scout (no battles). Returns Seeds, eggs and occasional param upgrades. Same-family pairs return 25% more |
| Hatchery | 1 → 4 | Hatches eggs (100 Seeds and 10 minutes) |

**Capacity:** the Den holds 30 creatures at the start and can be expanded to 100 in steps of 10 with Seeds. Release is allowed and returns Seeds.

**Team presets:** the player can save up to 6 named party layouts (creatures, cells and habits), such as "Brute swap" or "Swarm cleaver", and load one in a tap when choosing an expedition. Since habits are stored per creature, a preset stores a habit snapshot for each creature and restores it on load.

## Replay and debugger

The replay is the game's signature feature. When a team wipes, the player opens the fight and can see exactly why each creature did what it did.

**Battle log format.** The simulator emits one event per action:

```ts
type LogEvent = {
  tick: number;
  actorId: string;
  habitIndex: number | null;      // null = default action
  habitsChecked: { index: number; matched: boolean; reason: string }[];
  action: ActionId;
  targetIds: string[];
  results: { targetId: string; hpDelta: number; statusesAdded: string[] }[];
  signalsEmitted: SignalId[];
  notes: string[];                // e.g. "redirected by Taunt", "Stubborn roll ignored habits"
  stateHash: string;              // for determinism checks
};
```

**Replay screen:**

- A scrubbable timeline under the battle view, with markers for faints (red), Signals (blue) and boss mechanics (purple).
- Tapping a creature at any point shows its habit list with the habit that fired highlighted. Skipped habits show their reason, for example *"ally\_hp\_below 50: false (lowest ally 62%)"*.
- A **"Why?" button** on a faint jumps to the last 3 actions that damaged that creature.
- Plain-language log lines, for example *"Mossling → Habit 2 (ally HP < 40%) → Mend on Bramblehorn (+18 HP)"*.

**Fix and re-simulate:**

- From any point in the replay, the player taps **Edit habits here**, changes habits, and taps **Re-sim from here**.
- Re-sim restores the battle state snapshot at that tick and continues with the new habits and the same seed. Store a state snapshot every 25 ticks to make this fast.
- The result shows side by side: original outcome vs new outcome ("Wiped at tick 142" vs "Won at tick 188").
- Re-sims are free and unlimited. Applying the edited habits to the real team is one tap.

## Progression and economy

There are three progression tracks: creature level, creature Bond and tamer rank. Tamer rank and boss clears drive the big unlocks (party size, grid, mechanics). One soft currency, **Seeds**, keeps the economy simple.

| Track | How it's earned | What it unlocks |
| --- | --- | --- |
| Creature level (1–30) | XP from encounters (split across the party) and the Training Grounds | Stats +6% per level; evolution at 15 |
| Bond (0–4) | Bond XP from fights and the Bond Hearth | +1 habit slot per Bond level, up to the species cap |
| Tamer rank (1–10) | Account XP from first clears, boss kills and Endless Spire records | Unlock track stages, party size and grid (with boss clears), Den station slots |

**Tamer rank milestones:**

| Rank | Unlock |
| --- | --- |
| 1 | Party of 2, 3×3 grid, Unlock stage 1, Novice expeditions |
| 2 | Veteran expeditions, Unlock Shop |
| 3 | Party of 3 (also needs a Veteran boss clear) |
| 4 | Unlock stage 4 (Afflictions), second Scouting slot |
| 5 | 3×4 grid, Unlock stage 5 (Protection), Heroic expeditions |
| 6 | Signals (2 channels), Endless Spire |
| 7 | Party of 4 (also needs a Heroic boss clear) |
| 8 | Mythic expeditions, compound chips start dropping |
| 9 | All 4 Signals |
| 10 | Party of 5 (also needs a Mythic boss clear) |

**Seeds** come from encounters (10 + 2 × enemy level each), bosses (×5) and scouting. They are spent on the Unlock Shop (param upgrades and a few early unlocks), Den station and capacity upgrades, hatching eggs, training (1 level for a benched creature at 50 × its level) and Attunement (+1 spell capacity, 150 × next rank). **Moonstones** (M10) are a second, scarcer currency used only for banner pulls.

**Onboarding curve:**

1. **Minute 0:** pick a starter. It has 1 habit (`always → nearest_enemy → first move`) in a 2-slot list. Cragling joins. Win the first Novice encounter easily.
2. **Minute 3:** encounter 3 is unwinnable as-is. The game points to `self_hp_below` and Guard and prompts the first habit edit and the first grid move (put Cragling in Front).
3. **Minute 14:** the first Novice boss. Clearing it unlocks healing and `lowest_hp_ally`.
4. **Minute 20:** the first wipe. The game prompts the replay and the first re-sim.
5. **Hour 1–2:** the first Veteran boss clear unlocks party size 3, Taunt and Frontline. The game prompts the classic *ally\_hp\_below 25 → Frontline → Taunt* habit.

## Screens and UX

The app has a bottom tab bar with 5 tabs. Every screen is designed for one-handed portrait use.

| Tab | Purpose | Key elements |
| --- | --- | --- |
| Expedition | Home screen; watch the live fight | Battle canvas with both grids (top 55%), encounter progress (e.g. 5/9), speed toggle 1×/2×/4×, Recall, "Last wipe" card that opens the replay |
| Party | Place creatures and edit habits | The 3×3 (or 3×4) grid editor; locked cells shown greyed; party-size counter (e.g. 2/3); tap a creature to open the Habit Editor; preset save/load |
| Den | The hub | Living Den scene, station slots, hatchery, full collection list with filters (role, family, element) |
| Map | Choose a dungeon or raid | Dungeons/Raids tabs with scene cards, then difficulty; shows party cap, enemy grid size, rooms, and each boss's mechanic and answer |
| Tamer | Rank and settings | Unlock track progress, Unlock Shop, save export/import, reset |

**Grid editor:** drag creatures from a Den strip at the bottom onto cells. Each placed creature shows a role icon. Warnings appear for common mistakes, such as a melee creature in the Back row or no creature in the Front row.

**Habit Editor (the most important screen):**

- A vertical list of habit cards, one per slot. Each card reads as a sentence: **When** \[condition\] **→** \[target\] **→** \[action\].
- Tapping a part opens a bottom-sheet picker showing only unlocked, role-allowed, valid choices. Locked options appear at the bottom with the unlock that grants them.
- Drag to reorder. The Instinct card is pinned on top with a lock icon. Toggle to disable a habit without deleting it.
- A **Test** button runs a quick sim against a training dummy party and shows the log.

**Return-from-idle summary:** on app open after more than 2 minutes away, show encounters cleared, loot, eggs, Den station results, and either "Still going" or "Wiped on encounter N — View replay".

**Visual style:** pixel art with a cozy, mossy palette, a dark UI with soft rounded panels, and a pixel font for headers with a clean sans for body text. Damage numbers float up. Signals show as an icon bubble over the emitter, with a line to allies who react. Taunt draws a red tether from the taunting creature to its targets.

## Technical architecture

The simulator is a pure module that knows nothing about the UI. Everything else (idle progress, replays, re-sims, tests) calls it.

**File structure:**

```
instinct/
  index.html
  vite.config.ts            # base: './' for GitHub Pages
  .github/workflows/deploy.yml
  public/sprites/           # 32x32 PNGs, one per species, enemy and boss
  src/
    main.ts                 # app bootstrap, router
    data/
      roles.ts              # 3 roles, 9 sub-roles, baselines, passives, action permissions
      families.ts           # 10 families + family bond effects
      species.ts            # species (role, family, element, slots, temperament, instinct, mind, moves)
      moves.ts              # power, element, physical/elemental, shape, effects, required unlock stage
      conditions.ts         # condition defs + params
      targets.ts            # target selector defs
      unlocks.ts            # unlock track stages, rank milestones, shop items
      expeditions.ts        # enemy types, difficulties, encounter tables, affixes
      bosses.ts             # bosses, sizes, mechanics
    sim/
      rng.ts                # seeded PRNG + hash(seed, n)
      grid.ts               # cell math: rows, columns, adjacency, shapes, melee reach
      state.ts              # BattleState, snapshot/restore
      habits.ts             # evaluateHabits(creature, state) -> decision + reasons
      actions.ts            # moves, damage, statuses, taunt, interrupt, cleanse, signals
      bossMechanics.ts
      battle.ts             # runBattle(...)
    game/
      expedition.ts         # run state, offline catch-up, auto-repeat, encounter seeds
      den.ts                # stations, capacity, presets
      progression.ts        # XP, bond, tamer rank, unlocks, seeds
      catching.ts
      save.ts               # localStorage, versioning, migrations, export/import
    ui/
      battleCanvas.ts
      screens/              # expedition, party (grid editor), habitEditor, den, map, tamer, replay
      components/
  tests/
    sim.test.ts  habits.test.ts  grid.test.ts  budget.test.ts  save.test.ts
```

**Core contracts:**

```ts
function runBattle(
  player: CreatureInstance[],
  enemy: CreatureInstance[],
  seed: number,
  opts?: { maxTicks?: number; startFrom?: BattleSnapshot; snapshotEvery?: number }
): { winner: "player" | "enemy"; ticks: number; log: LogEvent[]; snapshots: BattleSnapshot[]; finalState: BattleState };

function evaluateHabits(actor: CombatantState, state: BattleState):
  { habitIndex: number | null; action: ActionId; targetIds: string[]; checked: HabitCheck[] };
```

**Determinism rules:**

- The simulator takes the seed as input and uses only `rng.ts`. No `Date.now()`, no `Math.random()`, no iterating over object keys where order could vary.
- Use integer math wherever possible and floor at defined points.
- Test: run the same battle 100 times and assert the final `stateHash` is identical every time.

**Save format** (`localStorage` key `instinct-save`):

```ts
type Cell = { row: 0 | 1 | 2; col: 0 | 1 | 2 | 3 };   // row 0 = Front

type SaveV1 = {
  version: 1;
  createdAt: number;
  tamer: { rank: number; xp: number; seeds: number };
  unlocked: { conditions: string[]; targets: string[]; actions: string[]; effects: string[];
              compounds: string[]; params: string[] };
  limits: { partySize: number; gridCols: 3 | 4 };
  creatures: { uid: string; speciesId: string; level: number; xp: number; bond: number; bondXp: number;
               slotsLost: number; habits: Habit[]; wildHabit?: Habit; station?: string }[];
  party: { uid: string; cell: Cell }[];
  presets: { name: string; party: { uid: string; cell: Cell; habits: Habit[] }[] }[];
  bossClears: Record<string, ("novice" | "veteran" | "heroic" | "mythic")[]>;
  expedition?: { type: string; difficulty: string; bossId: string; duo: boolean; autoRepeat: boolean;
                 seed: number; startedAt: number; partySnapshot: CreatureInstance[];
                 encountersCleared: number; wipedOn?: number };
  den: { capacity: number; stations: Record<string, { slots: number; uids: string[]; startedAt?: number }> };
  eggs: { speciesId: string; hatchAt?: number; wildHabit?: Habit }[];
  endlessRecord: number;
  habitTemplates: { name: string; subRole: string; habits: Habit[] }[];
  bestiary: Record<string, { seen: boolean; caught: boolean; masteryStars: 0 | 1 | 2 | 3; wins: number }>;
  bounties: { weekId: string; ids: string[]; completed: string[] };
};
```

Save on every meaningful change, debounced to once per 2 seconds. Export/import is base64 JSON. `save.ts` runs migrations when `version` is older than the current version.

**Performance target:** simulate one encounter headlessly in under 5 ms on a mid-range phone (5v5 on a 3×4 grid is the worst case), so 8 hours of catch-up (320 encounters at most) finishes in under 2 seconds. Show a short "Catching up…" overlay while it runs.

**Budget test:** `budget.test.ts` checks every species against the stat-vs-slot budget rule in Role design and fails if one is more than 10% off.

## Milestones and acceptance criteria

Build in this order. Each milestone ends with a deployed, playable build on GitHub Pages.

1. **M1 — Sim core on the grid (debug page only).**
   - `runBattle` supports parties of 2–5 on 3×3 and 3×4 grids, melee reach, row modifiers, area shapes, adjacency, all statuses, Taunt redirect, Interrupt, Cleanse, Signals, and multi-cell bosses.
   - All 16 MVP species pass the budget test.
   - Done when: the determinism test passes (100 identical runs), and the Ironhide Behemoth is beaten by a 2-tank party *with* the tank-swap habit but beats the same party without it.
2. **M2 — Battle view, grid editor and Habit Editor.**
   - The battle canvas animates both grids at 1×/2×/4× with placeholder sprites, HP bars, damage numbers, Taunt tethers and Signal bubbles.
   - The grid editor and Habit Editor work with unlock and role filtering, validation, reordering and the Test button.
   - Done when: a player can move a creature from Back to Front and change a habit on a phone, and see the difference in the next fight.
3. **M3 — Expeditions and idle progress.**
   - Brutes, Swarm, Arcanists and Undead at all 4 difficulties, Duo mode, the 4 MVP bosses, Rest stops, auto-repeat, offline catch-up with an 8-hour cap, return summary.
   - Save/load with versioning plus export/import.
   - Done when: closing the tab for 30 minutes and reopening it shows 20 encounters' worth of progress (or a wipe), and the same save on two devices produces identical results.
4. **M4 — Replay and re-sim.**
   - Timeline scrubbing, per-creature habit highlight with skip reasons, "Why?" on faints, snapshots every 25 ticks, edit and re-sim from any point, side-by-side outcome.
   - Done when: a player can find and fix the cause of a wipe without leaving the replay screen.
5. **M5 — Progression, unlocks, the Den and collection.**
   - Tamer rank, the Unlock track, party size and grid upgrades, Seeds, Unlock Shop, the Den scene and stations, presets, eggs and hatching, catching with preview fights, Wild Habits, extraction, evolution, family bonds.
   - Onboarding steps from Progression.
   - Done when: a fresh save reaches party size 3 in about 1–2 hours of mixed active and idle play, and owns at least 8 creatures by then.
6. **M6 — Polish.**
   - Pixel sprites for all species, enemies and bosses; simple sound effects; a PWA manifest so the app can be added to the home screen; a balance pass across all difficulties.
7. **M7 — More species.** 16 more species (32 total); see DECISIONS.md.
8. **M8 — Auto-attacks, spellpower and species passives.**
   - Every species has a free auto-attack; abilities cost SP; SP lasts the whole expedition with the replenish rules above; spell capacity grows with level and Attunement.
   - All 32 species have their passive from the table. The `self_sp_at_least` condition.
   - UI: SP bars in battle and on the Expedition screen, SP costs in the Habit Editor, SC and passive on the creature card, Attunement in the Den.
   - Done when: across the balance kit, a party that writes *always → signature* reaches the boss about as often as the same party that saves SP, but loses it far more often; and the existing balance targets still hold.
9. **M9 — Gear and runes.** Drops, three slots, random rolls, Legendaries, rune sockets, salvage and Dust, the Loot compare view. Done when: a player can see a drop, compare it across the party and equip it in under 10 seconds on a phone.
10. **M10 — Banners.** Moonstones, both banners, pity, 10-pulls, weekly featured rotation, duplicates to Essence. Done when: a fresh save can afford its first 10-pull in about a week of normal play without spending anything.

## Out of scope for the MVP

These ideas are deliberately left out of the first build. Keep the code open to them, but don't build them yet.

- **Constructs and Tricksters expedition types** and their bosses (the Bastion Engine and The Tangler). The data model should already support them.
- **More families' species** beyond the 16 MVP creatures; the target is about 100 at full release.
- **Async PvP ghost ladder:** upload a party and its habits for others to fight. It needs a backend. Because the sim is deterministic, only party data and seeds need storing.
- **OR and NOT compound conditions**, and habits with more than two conditions.
- **Party sizes above 5 or grids larger than 3×4.** These caps are permanent design limits, not just MVP limits.
- **Monetization.** If it's ever added, sell cosmetics, Den decorations or extra preset slots, never unlocks, power or Moonstones.
- **Native mobile builds** (a Capacitor wrapper for iOS/Android) after the PWA proves the game is fun.
