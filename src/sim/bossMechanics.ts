// Boss mechanics, driven by the `mechanics` list on a boss blueprint.
// Each handler is a pure function of the battle state.

import { blueprint } from '../data/registry';
import { applyStatus, type TurnCtx } from './actions';
import { isCellFree } from './grid';
import { hpPct, living, makeCombatant, other, removeStatus, type BattleState, type CombatantState } from './state';

type Ctx = TurnCtx;

/** Called after an attacker damages a target. */
export function onHit(s: BattleState, ctx: Ctx, attacker: CombatantState, target: CombatantState, _lost: number): void {
  if (!attacker.mechanics.length || !target.alive) return;
  for (const m of attacker.mechanics) {
    if (m.type === 'sunder_on_hit') applyStatus(s, ctx, attacker, target, 'sunder', { stacks: m.stacks });
  }
}

/** Called at the start of a boss's turn, after statuses tick. Returns true if it marked a boss mechanic. */
export function onTurnStart(s: BattleState, ctx: Ctx, boss: CombatantState): boolean {
  let fired = false;
  for (const m of boss.mechanics) {
    switch (m.type) {
      case 'doom_lowest_every': {
        if (boss.turn % m.turns !== 0) break;
        const foes = living(s, other(boss.side));
        if (!foes.length) break;
        const t = foes.reduce((a, b) => (hpPct(b) < hpPct(a) ? b : a));
        applyStatus(s, ctx, boss, t, 'doom', { turns: m.doomTurns });
        ctx.notes.push(`boss mechanic: Doom on ${t.name}`);
        fired = true;
        break;
      }
      case 'silence_party_on_turn': {
        if (boss.turn !== m.turn) break;
        for (const t of living(s, other(boss.side))) applyStatus(s, ctx, boss, t, 'silenced', { turns: m.silenceTurns });
        ctx.notes.push('boss mechanic: party Silenced');
        fired = true;
        break;
      }
      case 'exposed_cycle': {
        if (boss.turn === 1) {
          applyStatus(s, ctx, boss, boss, 'shielded', { value: m.shield });
          fired = true;
        } else if (boss.turn % m.every === 0) {
          removeStatus(boss, 'shielded');
          applyStatus(s, ctx, boss, boss, 'exposed', { turns: m.exposedTurns });
          ctx.notes.push('boss mechanic: Exposed');
          fired = true;
        } else if (boss.turn % m.every === m.exposedTurns) {
          applyStatus(s, ctx, boss, boss, 'shielded', { value: m.shield });
          fired = true;
        }
        break;
      }
      case 'spawn': {
        if (boss.turn % m.every !== 0) break;
        const n = spawn(s, boss, m.speciesId, m.count, m.row);
        if (n) {
          ctx.notes.push(`mechanic: ${boss.name} calls ${n} ${blueprint(m.speciesId).name}${n > 1 ? 's' : ''}`);
          fired = true;
        }
        break;
      }
      case 'swap_habits': {
        if (!m.turns.includes(boss.turn)) break;
        for (const t of living(s, other(boss.side))) {
          const i = t.instinctCount;
          if (t.habits.length >= i + 2) [t.habits[i], t.habits[i + 1]] = [t.habits[i + 1], t.habits[i]];
        }
        ctx.notes.push("boss mechanic: every creature's top two habits swapped");
        fired = true;
        break;
      }
      case 'sunder_on_hit':
      case 'revive_once':
        break;
    }
  }
  return fired;
}

/**
 * Place up to `count` new creatures in free cells of `row` on the spawner's
 * side. A full row gets none, so adds never pile up past one row. They share
 * the spawner's power scaling (a Novice boss calls Novice-strength adds).
 */
function spawn(s: BattleState, owner: CombatantState, speciesId: string, count: number, row: number): number {
  const side = owner.side;
  const cols = s.cols[side];
  const sp = blueprint(speciesId);
  let placed = 0;
  for (let c = 0; c < cols && placed < count; c++) {
    if (!isCellFree(row, c, living(s, side), cols)) continue;
    s.spawned += 1;
    const inst = {
      uid: `${owner.id}~${s.spawned}`, speciesId, level: owner.level, cell: { row, col: c }, habits: sp.aiHabits ?? [],
      ...(owner.powerPct !== undefined ? { powerPct: owner.powerPct } : {}),
    };
    s.combatants.push(makeCombatant(inst, side, s.combatants.length, s.bonds[side]));
    placed++;
  }
  return placed;
}
