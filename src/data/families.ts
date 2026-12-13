import type { FamilyId } from './types';

export type FamilyDef = { id: FamilyId; name: string; bond: string };

export const FAMILIES: FamilyDef[] = [
  { id: 'wyrmkin', name: 'Wyrmkin', bond: '+10% damage on charged moves' },
  { id: 'golemforged', name: 'Golemforged', bond: '+8% DEF to the whole party' },
  { id: 'bonebound', name: 'Bonebound', bond: 'First creature to faint revives once at 20% HP' },
  { id: 'mycelial', name: 'Mycelial', bond: 'Poisons and Roots last +1 turn' },
  { id: 'wildfang', name: 'Wildfang', bond: '+10% SPD for the first 3 turns' },
  { id: 'chitin', name: 'Chitin', bond: '+15% damage to Back-row targets' },
  { id: 'elemental', name: 'Elemental', bond: 'Elemental type advantage becomes 1.6× instead of 1.5×' },
  { id: 'deepborn', name: 'Deepborn', bond: 'Silence and Stun last +1 turn' },
  { id: 'fae', name: 'Fae', bond: 'Signals refund an extra 10 charge' },
  { id: 'oddities', name: 'Oddities', bond: 'Mimic and Echo minds trigger twice per battle for free' },
];

/** Number of same-family creatures deployed to activate a bond. */
export const BOND_SIZE = 2;

export const BOND_NUMBERS = {
  wyrmkinChargedBonus: 0.1,
  golemforgedDef: 0.08,
  boneboundReviveHp: 0.2,
  mycelialExtraTurns: 1,
  wildfangSpd: 0.1,
  wildfangTurns: 3,
  chitinBackRowBonus: 0.15,
  elementalSuperEffective: 1.6,
  deepbornExtraTurns: 1,
  faeExtraRefund: 10,
};
