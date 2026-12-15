// Dungeons and raids: where expeditions go. Each dungeon is one enemy type's
// lair, walked room by room to its boss. A raid chains two dungeons' wings and
// both their bosses into one longer run. See DESIGN.md "Dungeons and raids".

import type { DifficultyId, EnemyTypeId } from './expeditions';

export type RoomKind = 'fight' | 'rest' | 'boss';
/** One room of a run. `type` is whose creatures (and boss) fill it; dungeons use their own. */
export type Room = { kind: RoomKind; name: string; type?: EnemyTypeId };

export type InstanceDef = {
  id: string;
  kind: 'dungeon' | 'raid';
  name: string;
  /** Scene art in public/scenes/<scene>.png. */
  scene: string;
  blurb: string;
  /** A dungeon's enemy type, or a raid's wings in order. */
  types: EnemyTypeId[];
  rooms: Room[];
  /** Difficulties a raid can be run at. Dungeons run at all of them. */
  difficulties?: DifficultyId[];
};

const f = (name: string, type?: EnemyTypeId): Room => ({ kind: 'fight', name, type });
const rest = (name: string): Room => ({ kind: 'rest', name });
const boss = (name: string, type?: EnemyTypeId): Room => ({ kind: 'boss', name, type });

/** 7 fights, a rest after the third, then the boss: the original expedition shape. */
export const DUNGEONS: InstanceDef[] = [
  {
    id: 'ironhide_warcamp', kind: 'dungeon', name: 'Ironhide Warcamp', scene: 'warcamp', types: ['brutes'],
    blurb: 'A raider camp clinging to the Shattered Highlands, guarded by boars and rams that hit like landslides.',
    rooms: [f('Palisade Gate'), f('Boar Pens'), f('Raider Tents'), rest('Watchfire'), f('Ram Run'), f('Training Pit'), f('Smithy'), f('War Drums'), boss("Behemoth's Hall")],
  },
  {
    id: 'hive_hollows', kind: 'dungeon', name: 'Hive Hollows', scene: 'hive', types: ['swarm'],
    blurb: 'Amber tunnels dripping with honey, where the swarm pours out of every wall.',
    rooms: [f('Burrow Mouth'), f('Waxworks'), f('Drone Galleries'), rest('Honey Spring'), f('Stinger Nest'), f('Grub Nursery'), f('Royal Jelly Vats'), f('Comb Bridge'), boss('Brood Chamber')],
  },
  {
    id: 'starfall_observatory', kind: 'dungeon', name: 'Starfall Observatory', scene: 'observatory', types: ['arcanists'],
    blurb: 'A broken observatory under falling stars. Its casters charge spells from far behind their wards.',
    rooms: [f('Moonlit Steps'), f('Ward Hall'), f('Orrery'), rest('Quiet Library'), f('Star Chart Vault'), f('Crystal Gallery'), f('Lens Room'), f('Upper Dome'), boss('Oracle’s Eye')],
  },
  {
    id: 'ossuary_crypts', kind: 'dungeon', name: 'Ossuary Crypts', scene: 'ossuary', types: ['undead'],
    blurb: 'Bone-lined catacombs lit by green candles. What falls here rarely stays down.',
    rooms: [f('Crypt Door'), f('Rat Warrens'), f('Bone Gallery'), rest('Chapel Alcove'), f('Hound Kennels'), f('Wisp Lanterns'), f('Charnel Pit'), f('Skull Stair'), boss('Archskull’s Throne')],
  },
];

/** Two wings, each ending in its dungeon's boss, with a rest between and before the finale. */
export const RAIDS: InstanceDef[] = [
  {
    id: 'sunken_ossuary', kind: 'raid', name: 'The Sunken Ossuary', scene: 'sunken', types: ['swarm', 'undead'],
    difficulties: ['veteran', 'heroic', 'mythic'],
    blurb: 'A drowned chapel where the hive has nested in the bones. The Broodmother guards the nave; the Archskull waits below.',
    rooms: [
      f('Flooded Narthex', 'swarm'), f('Comb-Choked Pews', 'swarm'), f('Bell Tower Hive', 'swarm'), boss('The Nave', 'swarm'),
      rest('Dry Vestry'),
      f('Drowned Stair', 'undead'), f('Ossuary Pools', 'undead'), f('Reliquary', 'undead'), rest('Last Candle'), boss('The Undercroft', 'undead'),
    ],
  },
  {
    id: 'skyforge_bastion', kind: 'raid', name: 'Skyforge Bastion', scene: 'skyforge', types: ['brutes', 'arcanists'],
    difficulties: ['veteran', 'heroic', 'mythic'],
    blurb: 'A fortress forge chained above the clouds. The Behemoth holds the forge floor; the Starwyrm Oracle commands the spire crystals.',
    rooms: [
      f('Chain Bridge', 'brutes'), f('Bellows Hall', 'brutes'), f('Anvil Yard', 'brutes'), boss('Forge Floor', 'brutes'),
      rest('Cooling Pools'),
      f('Crystal Stair', 'arcanists'), f('Rune Looms', 'arcanists'), f('Cloud Gallery', 'arcanists'), rest('Windward Ledge'), boss('Spire Crown', 'arcanists'),
    ],
  },
];

export const INSTANCES: InstanceDef[] = [...DUNGEONS, ...RAIDS];

export function instanceDef(id: string): InstanceDef {
  const x = INSTANCES.find((i) => i.id === id);
  if (!x) throw new Error(`Unknown dungeon or raid: ${id}`);
  return x;
}

/** The dungeon of an enemy type (old saves store only the type). */
export function dungeonOf(type: EnemyTypeId): InstanceDef | undefined {
  return DUNGEONS.find((d) => d.types[0] === type);
}

/** The enemy type whose creatures fill a room. */
export function roomType(inst: InstanceDef, room: Room): EnemyTypeId {
  return room.type ?? inst.types[0];
}
