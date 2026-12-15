import type { MoveDef } from './types';

// Unlock stages: 1 damage · 2 heals · 3 Row/Column shapes · 4 Burned/Poisoned/Rooted
// 5 Shield · 6 Signals · 7 Interrupt/Stunned/Silenced · 8 Splash/All shapes.

export const MOVES: MoveDef[] = [
  // Cragling (Bulwark)
  { id: 'rock_slam', name: 'Rock Slam', power: 20, element: 'stone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'harden', name: 'Harden', power: 0, element: 'stone', kind: 'physical', range: 'ranged', shape: 'single', side: 'ally', effects: [{ type: 'shield', amount: 25 }], stage: 5, sp: 2 },
  // Bramblehorn (Brawler)
  { id: 'horn_jab', name: 'Horn Jab', power: 22, element: 'moss', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'thorn_hide', name: 'Thorn Hide', power: 0, element: 'moss', kind: 'physical', range: 'ranged', shape: 'single', side: 'ally', effects: [{ type: 'status', status: 'thorned' }, { type: 'status', status: 'guarding' }], stage: 1, sp: 2 },
  // Ossuary Hound (Warden)
  { id: 'bone_bite', name: 'Bone Bite', power: 20, element: 'bone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'marrow_ward', name: 'Marrow Ward', power: 0, element: 'bone', kind: 'elemental', range: 'ranged', shape: 'single', side: 'ally', effects: [{ type: 'shield', amount: 15 }], stage: 5, sp: 1 },
  // Pyrrhox (Striker)
  { id: 'blaze_rush', name: 'Blaze Rush', power: 30, element: 'ember', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1, sp: 2 },
  { id: 'claw', name: 'Claw', power: 22, element: 'neutral', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  // Riptusk (Striker)
  { id: 'gore', name: 'Gore', power: 26, element: 'tide', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'undertow', name: 'Undertow', power: 24, element: 'tide', kind: 'physical', range: 'ranged', shape: 'column', side: 'enemy', effects: [], stage: 3, sp: 3 },
  // Mimicrate (Striker)
  { id: 'chomp', name: 'Chomp', power: 26, element: 'stone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'lure_snap', name: 'Lure Snap', power: 14, element: 'stone', kind: 'physical', range: 'ranged', shape: 'single', side: 'enemy', effects: [{ type: 'pull_front' }], stage: 3, sp: 2 },
  // Emberwyrm (Caster)
  { id: 'flame_spit', name: 'Flame Spit', power: 22, element: 'ember', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'inferno', name: 'Inferno', power: 60, element: 'ember', kind: 'elemental', range: 'ranged', shape: 'column', side: 'enemy', chargeTurns: 2, effects: [], stage: 3, sp: 4 },
  // Grimskull (Caster)
  { id: 'hex_bolt', name: 'Hex Bolt', power: 22, element: 'bone', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'soul_flare', name: 'Soul Flare', power: 30, element: 'bone', kind: 'elemental', range: 'ranged', shape: 'row', side: 'enemy', effects: [{ type: 'strip_buff' }], stage: 3, sp: 3 },
  // Mantiss (Skirmisher)
  { id: 'scythe_dash', name: 'Scythe Dash', power: 20, element: 'moss', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'backline_pounce', name: 'Backline Pounce', power: 26, element: 'moss', kind: 'physical', range: 'melee', reachAny: true, shape: 'single', side: 'enemy', effects: [], stage: 1, sp: 2 },
  // Cindermite (Skirmisher)
  { id: 'singe', name: 'Singe', power: 14, element: 'ember', kind: 'elemental', range: 'melee', shape: 'single', side: 'enemy', effects: [{ type: 'status', status: 'burned' }], stage: 4, sp: 2 },
  { id: 'spark', name: 'Spark', power: 18, element: 'ember', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  // Sporeling (Mender)
  { id: 'mend', name: 'Mend', power: 0, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'single', side: 'ally', effects: [{ type: 'heal', power: 12 }], stage: 2, sp: 1 },
  { id: 'spore_cloud', name: 'Spore Cloud', power: 10, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'splash', side: 'enemy', effects: [{ type: 'status', status: 'poisoned' }], stage: 8, sp: 3 },
  // Driplet (Mender)
  { id: 'bubble', name: 'Bubble', power: 0, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'single', side: 'ally', effects: [{ type: 'shield', amount: 20 }], stage: 5, sp: 1 },
  { id: 'soothing_splash', name: 'Soothing Splash', power: 0, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'row', side: 'ally', effects: [{ type: 'heal', power: 8 }], stage: 3, sp: 2 },
  // Thornvine (Hexer)
  { id: 'root_snare', name: 'Root Snare', power: 10, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [{ type: 'status', status: 'rooted' }], stage: 4, sp: 2 },
  { id: 'lash', name: 'Lash', power: 18, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  // Hushfin (Hexer)
  { id: 'mute_wave', name: 'Mute Wave', power: 10, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [{ type: 'status', status: 'silenced' }], stage: 7, sp: 2 },
  { id: 'ink_cloud', name: 'Ink Cloud', power: 12, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'splash', side: 'enemy', effects: [{ type: 'status', status: 'stunned', chance: 0.3 }], stage: 8, sp: 3 },
  // Wispwick (Tactician)
  { id: 'flicker', name: 'Flicker', power: 16, element: 'radiant', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'lantern_call', name: 'Lantern Call', power: 0, element: 'ember', kind: 'elemental', range: 'ranged', shape: 'single', side: 'ally', effects: [{ type: 'charge_gift', amount: 30 }], stage: 6, sp: 1 },
  // Echobat (Tactician)
  { id: 'screech', name: 'Screech', power: 8, element: 'stone', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [{ type: 'interrupt' }], stage: 7, sp: 1 },
  { id: 'rally_cry', name: 'Rally Cry', power: 0, element: 'stone', kind: 'elemental', range: 'ranged', shape: 'all', side: 'ally', effects: [{ type: 'status', status: 'rallied' }], stage: 8, sp: 3 },

  // ---- M7 species --------------------------------------------------
  // Frostdrake (Caster): a 2-turn single-target nuke for bosses.
  { id: 'frost_breath', name: 'Frost Breath', power: 22, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'glacier_lance', name: 'Glacier Lance', power: 70, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', chargeTurns: 2, effects: [], stage: 3, sp: 4 },
  // Thunderwyvern (Striker): a 1-turn charged dive that reaches any row.
  { id: 'talon_rake', name: 'Talon Rake', power: 22, element: 'ember', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'storm_dive', name: 'Storm Dive', power: 48, element: 'ember', kind: 'physical', range: 'melee', reachAny: true, shape: 'single', side: 'enemy', chargeTurns: 1, effects: [], stage: 3, sp: 3 },
  // Geodeshell (Warden): shields a whole row of allies.
  { id: 'shell_ram', name: 'Shell Ram', power: 20, element: 'stone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'geode_wall', name: 'Geode Wall', power: 0, element: 'stone', kind: 'physical', range: 'ranged', shape: 'row', side: 'ally', effects: [{ type: 'shield', amount: 14 }], stage: 5, sp: 3 },
  // Cogscarab (Tactician): a small Shield on the whole party.
  { id: 'gear_toss', name: 'Gear Toss', power: 14, element: 'stone', kind: 'physical', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'spring_guard', name: 'Spring Guard', power: 0, element: 'stone', kind: 'physical', range: 'ranged', shape: 'all', side: 'ally', effects: [{ type: 'shield', amount: 10 }], stage: 8, sp: 3 },
  // Vertebrake (Skirmisher): roots its target, so it can't Swap away.
  { id: 'spine_whip', name: 'Spine Whip', power: 18, element: 'bone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'coil_crush', name: 'Coil Crush', power: 18, element: 'bone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [{ type: 'status', status: 'rooted' }], stage: 4, sp: 2 },
  // Ribcrab (Brawler): a melee hit that strips a buff.
  { id: 'pincer', name: 'Pincer', power: 22, element: 'bone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'crack_shell', name: 'Crack Shell', power: 18, element: 'bone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [{ type: 'strip_buff' }], stage: 1, sp: 1 },
  // Moldmaw (Brawler): melee that often poisons.
  { id: 'mold_bash', name: 'Mold Bash', power: 22, element: 'moss', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'rot_tusk', name: 'Rot Tusk', power: 20, element: 'moss', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [{ type: 'status', status: 'poisoned', chance: 0.6 }], stage: 4, sp: 2 },
  // Glowcap Snail (Mender): a small heal on the whole party.
  { id: 'slime_spit', name: 'Slime Spit', power: 14, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'lumen_bloom', name: 'Lumen Bloom', power: 0, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'all', side: 'ally', effects: [{ type: 'heal', power: 6 }], stage: 8, sp: 3 },
  // Lunamoth (Hexer): marks a target Exposed (+50% damage taken).
  { id: 'dust_wing', name: 'Dust Wing', power: 14, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'moonmark', name: 'Moonmark', power: 6, element: 'radiant', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [{ type: 'status', status: 'exposed' }], stage: 4, sp: 2 },
  // Glassfly (Tactician): a coin-flip Stun.
  { id: 'prism_flash', name: 'Prism Flash', power: 14, element: 'radiant', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'dazzle', name: 'Dazzle', power: 6, element: 'radiant', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [{ type: 'status', status: 'stunned', chance: 0.5 }], stage: 7, sp: 2 },
  // Magmoss (Bulwark): Shield plus thorns on itself or an ally.
  { id: 'magma_fist', name: 'Magma Fist', power: 20, element: 'ember', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'molten_hide', name: 'Molten Hide', power: 0, element: 'ember', kind: 'physical', range: 'ranged', shape: 'single', side: 'ally', effects: [{ type: 'shield', amount: 15 }, { type: 'status', status: 'thorned' }], stage: 5, sp: 2 },
  // Stormote (Caster): an instant Splash that may Stun.
  { id: 'jolt', name: 'Jolt', power: 20, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'thunderclap', name: 'Thunderclap', power: 26, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'splash', side: 'enemy', effects: [{ type: 'status', status: 'stunned', chance: 0.25 }], stage: 8, sp: 3 },
  // Krakling (Warden): drags a Back-row enemy to the Front.
  { id: 'tentacle_slap', name: 'Tentacle Slap', power: 22, element: 'tide', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'deep_grab', name: 'Deep Grab', power: 16, element: 'tide', kind: 'physical', range: 'ranged', shape: 'single', side: 'enemy', effects: [{ type: 'pull_front' }], stage: 3, sp: 2 },
  // Lunahare (Mender): a heal that also speeds the ally up.
  { id: 'moon_salve', name: 'Moon Salve', power: 0, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'single', side: 'ally', effects: [{ type: 'heal', power: 11 }], stage: 2, sp: 1 },
  { id: 'quickening', name: 'Quickening', power: 0, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'single', side: 'ally', effects: [{ type: 'heal', power: 6 }, { type: 'charge_gift', amount: 25 }], stage: 6, sp: 2 },
  // Kitsuneko (Hexer): Burns a Splash.
  { id: 'foxflame', name: 'Foxflame', power: 16, element: 'ember', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'foxfire_ring', name: 'Foxfire Ring', power: 10, element: 'ember', kind: 'elemental', range: 'ranged', shape: 'splash', side: 'enemy', effects: [{ type: 'status', status: 'burned', chance: 0.6 }], stage: 8, sp: 3 },
  // Kettlebrute (Bulwark): scalds the enemy Front row.
  { id: 'lid_slam', name: 'Lid Slam', power: 20, element: 'tide', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'boil_over', name: 'Boil Over', power: 14, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'row', side: 'enemy', effects: [{ type: 'status', status: 'burned', chance: 0.5 }], stage: 4, sp: 3 },

  // ---- M8 auto-attacks for supports whose first move wasn't a ranged hit
  { id: 'spore_pop', name: 'Spore Pop', power: 14, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'droplet', name: 'Droplet', power: 14, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'fin_flick', name: 'Fin Flick', power: 14, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'wing_buffet', name: 'Wing Buffet', power: 14, element: 'stone', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'petal_toss', name: 'Petal Toss', power: 14, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },

  // Boss moves
  { id: 'crushing_blow', name: 'Crushing Blow', power: 34, element: 'stone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'cataclysm', name: 'Cataclysm', power: 0, element: 'neutral', kind: 'elemental', range: 'ranged', shape: 'all', side: 'enemy', chargeTurns: 3, effects: [{ type: 'percent_max_hp', percent: 60 }], stage: 1 },
  { id: 'star_lance', name: 'Star Lance', power: 22, element: 'radiant', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  // Biome enemy moves (M3)
  { id: 'tusk_charge', name: 'Tusk Charge', power: 24, element: 'ember', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'ram_slam', name: 'Ram Slam', power: 22, element: 'stone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'rake', name: 'Rake', power: 18, element: 'moss', kind: 'physical', range: 'melee', reachAny: true, shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'shell_bash', name: 'Shell Bash', power: 16, element: 'stone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'nip', name: 'Nip', power: 14, element: 'moss', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'buzz_bolt', name: 'Buzz Bolt', power: 14, element: 'ember', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'sting', name: 'Sting', power: 16, element: 'ember', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [{ type: 'status', status: 'poisoned', chance: 0.3 }], stage: 1 },
  { id: 'acid_spit', name: 'Acid Spit', power: 16, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'splash', side: 'enemy', effects: [{ type: 'status', status: 'poisoned', chance: 0.5 }], stage: 1 },
  { id: 'brood_spit', name: 'Brood Spit', power: 22, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'row', side: 'enemy', effects: [], stage: 1 },
  { id: 'arcane_volley', name: 'Arcane Volley', power: 34, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'all', side: 'enemy', chargeTurns: 2, effects: [], stage: 1 },
  { id: 'stone_fist', name: 'Stone Fist', power: 18, element: 'stone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'hush_dust', name: 'Hush Dust', power: 10, element: 'tide', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [{ type: 'status', status: 'silenced' }], stage: 1 },
  { id: 'gnaw', name: 'Gnaw', power: 16, element: 'bone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'wisp_bolt', name: 'Wisp Bolt', power: 18, element: 'bone', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'grave_bite', name: 'Grave Bite', power: 22, element: 'bone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'doom_whisper', name: 'Doom Whisper', power: 8, element: 'bone', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [{ type: 'status', status: 'doom', chance: 0.25 }], stage: 1 },
  { id: 'piston_strike', name: 'Piston Strike', power: 28, element: 'stone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'tangle_lash', name: 'Tangle Lash', power: 22, element: 'moss', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  // Practice enemy moves
  { id: 'dummy_swat', name: 'Swat', power: 8, element: 'neutral', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'brute_smash', name: 'Smash', power: 24, element: 'stone', kind: 'physical', range: 'melee', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'star_bolt', name: 'Star Bolt', power: 20, element: 'radiant', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
  { id: 'grave_touch', name: 'Grave Touch', power: 24, element: 'bone', kind: 'elemental', range: 'ranged', shape: 'single', side: 'enemy', effects: [], stage: 1 },
];

const MOVE_INDEX = new Map(MOVES.map((m) => [m.id, m]));

export function moveDef(id: string): MoveDef | undefined {
  return MOVE_INDEX.get(id);
}
