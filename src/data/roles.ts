import type { BaseStats, RoleId, SharedActionId, SubRoleId } from './types';

export type SubRoleDef = {
  id: SubRoleId;
  role: RoleId;
  name: string;
  slotRange: [number, number];
  baseline: BaseStats; // ATK/MAG listed as the primary attack stat in `atk` and `mag`
  passive: string;
  /** Spell capacity at level 1 (DESIGN.md "Auto-attacks, abilities and spellpower"). */
  spellCap: number;
};

/** Level-1 archetype baselines from DESIGN.md "Role design". */
export const SUB_ROLES: SubRoleDef[] = [
  { id: 'bulwark', role: 'tank', name: 'Bulwark', slotRange: [2, 2], baseline: { hp: 120, atk: 8, mag: 8, def: 16, spd: 6 }, passive: 'Takes 20% less damage while in the Front row', spellCap: 6 },
  { id: 'brawler', role: 'tank', name: 'Brawler', slotRange: [2, 3], baseline: { hp: 100, atk: 12, mag: 12, def: 12, spd: 7 }, passive: 'Heals for 10% of damage dealt', spellCap: 6 },
  { id: 'warden', role: 'tank', name: 'Warden', slotRange: [3, 3], baseline: { hp: 90, atk: 10, mag: 10, def: 12, spd: 8 }, passive: 'Taunt also grants Shield 10 to adjacent allies', spellCap: 7 },
  { id: 'striker', role: 'damage', name: 'Striker', slotRange: [2, 3], baseline: { hp: 70, atk: 18, mag: 18, def: 8, spd: 9 }, passive: '+20% damage to targets below 50% HP', spellCap: 6 },
  { id: 'caster', role: 'damage', name: 'Caster', slotRange: [3, 4], baseline: { hp: 55, atk: 18, mag: 18, def: 5, spd: 10 }, passive: 'Charged moves take 1 fewer turn', spellCap: 10 },
  { id: 'skirmisher', role: 'damage', name: 'Skirmisher', slotRange: [4, 5], baseline: { hp: 50, atk: 14, mag: 14, def: 5, spd: 14 }, passive: 'Melee can reach any enemy row; +15% damage to the Back row', spellCap: 6 },
  { id: 'mender', role: 'support', name: 'Mender', slotRange: [3, 4], baseline: { hp: 60, atk: 14, mag: 14, def: 7, spd: 10 }, passive: 'Heals self for 25% of healing given', spellCap: 16 },
  { id: 'hexer', role: 'support', name: 'Hexer', slotRange: [4, 5], baseline: { hp: 50, atk: 12, mag: 12, def: 6, spd: 12 }, passive: 'Statuses it applies last 1 extra turn', spellCap: 9 },
  { id: 'tactician', role: 'support', name: 'Tactician', slotRange: [5, 6], baseline: { hp: 40, atk: 8, mag: 8, def: 5, spd: 16 }, passive: 'Emitting a Signal refunds 30 charge', spellCap: 9 },
];

/** Numbers used by sub-role passives. Kept here so the sim has no magic numbers. */
export const PASSIVES = {
  bulwarkFrontReduction: 0.2,
  brawlerLifesteal: 0.1,
  wardenTauntShield: 10,
  strikerExecuteBonus: 0.2,
  strikerExecuteThreshold: 0.5,
  casterChargeReduction: 1,
  skirmisherBackRowBonus: 0.15,
  menderSelfHeal: 0.25,
  hexerExtraTurns: 1,
  tacticianSignalRefund: 30,
};

/** Who may use each shared action. A sub-role listed in `subRoles` is allowed even if its role is not. */
export const ACTION_PERMISSIONS: Record<SharedActionId, { roles: RoleId[]; subRoles: SubRoleId[] }> = {
  guard: { roles: ['tank', 'damage', 'support', 'boss'], subRoles: [] },
  swap: { roles: ['tank', 'damage', 'support', 'boss'], subRoles: [] },
  wait: { roles: ['tank', 'damage', 'support', 'boss'], subRoles: [] },
  taunt: { roles: ['tank', 'boss'], subRoles: [] },
  shield: { roles: ['support', 'boss'], subRoles: ['warden'] },
  interrupt: { roles: ['tank', 'boss'], subRoles: ['skirmisher', 'hexer'] },
  cleanse: { roles: ['support', 'boss'], subRoles: [] },
  emit_rally: { roles: ['tank', 'damage', 'support', 'boss'], subRoles: [] },
  emit_charging: { roles: ['tank', 'damage', 'support', 'boss'], subRoles: [] },
  emit_open: { roles: ['tank', 'damage', 'support', 'boss'], subRoles: [] },
  emit_retreat: { roles: ['tank', 'damage', 'support', 'boss'], subRoles: [] },
};

export function subRoleDef(id: SubRoleId): SubRoleDef | undefined {
  return SUB_ROLES.find((s) => s.id === id);
}
