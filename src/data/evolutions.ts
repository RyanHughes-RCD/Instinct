// Evolution (DESIGN.md "Creatures"): at level 15 a creature can evolve. Stats
// +20%, and one thinking trait changes: +1 slot cap, a new Instinct, or a new
// Mind. A creature never changes role when it evolves.

import type { Habit, MindId } from './types';

export const EVOLVE_LEVEL = 15;
export const EVOLVE_STAT_MULT = 1.2;

export type EvolutionDef = {
  name: string;
  /** The one trait that changes. */
  change: { type: 'slot' } | { type: 'instinct'; instinct: Habit } | { type: 'mind'; mind: MindId };
  /** Shown on the creature card. */
  text: string;
};

const slot = (name: string): EvolutionDef => ({ name, change: { type: 'slot' }, text: '+1 habit slot cap' });

export const EVOLUTIONS: Record<string, EvolutionDef> = {
  cragling: {
    name: 'Cragmaw',
    change: { type: 'instinct', instinct: { condition: 'self_hp_below', param: 40, target: 'self', action: 'harden', enabled: true } },
    text: 'New Instinct: My HP < 40% → Itself → Harden',
  },
  bramblehorn: slot('Thornmane'),
  ossuary_hound: slot('Cryptwarden'),
  pyrrhox: {
    name: 'Pyrrhaxe',
    change: { type: 'instinct', instinct: { condition: 'enemy_hp_below', param: 25, target: 'lowest_hp_enemy', action: 'blaze_rush', enabled: true } },
    text: 'New Instinct: Any enemy’s HP < 25% → Lowest-HP enemy → Blaze Rush',
  },
  riptusk: slot('Maelstusk'),
  mimicrate: { name: 'Mimivault', change: { type: 'mind', mind: 'echo' }, text: 'New Mind: Echo (move and Signal in one turn)' },
  emberwyrm: slot('Emberdrake'),
  grimskull: slot('Crowned Grimskull'),
  mantiss: slot('Reapmantis'),
  cindermite: slot('Cinderwing'),
  sporeling: slot('Toadstool Elder'),
  driplet: slot('Tidepool'),
  thornvine: slot('Bramblewood'),
  hushfin: slot('Hushleviathan'),
  wispwick: { name: 'Lanternwisp', change: { type: 'mind', mind: 'reader' }, text: 'New Mind: Reader' },
  echobat: slot('Echowing'),
  // M7 species
  frostdrake: slot('Glacierdrake'),
  thunderwyvern: {
    name: 'Stormwyvern',
    change: { type: 'instinct', instinct: { condition: 'enemy_hp_below', param: 30, target: 'lowest_hp_enemy', action: 'storm_dive', enabled: true } },
    text: 'New Instinct: Any enemy’s HP < 30% → Lowest-HP enemy → Storm Dive',
  },
  geodeshell: slot('Amethortoise'),
  cogscarab: { name: 'Clockbeetle', change: { type: 'mind', mind: 'echo' }, text: 'New Mind: Echo (move and Signal in one turn)' },
  vertebrake: slot('Spinewyrm'),
  ribcrab: slot('Ossiclaw'),
  moldmaw: slot('Rotboar'),
  glowcap_snail: slot('Lanterncap'),
  lunamoth: slot('Eclipse Moth'),
  glassfly: slot('Prismwing'),
  magmoss: slot('Magmound'),
  stormote: slot('Tempestmote'),
  krakling: slot('Krakenling'),
  lunahare: slot('Moonbound Hare'),
  kitsuneko: slot('Kyubi'),
  kettlebrute: slot('Cauldronbrute'),
};
