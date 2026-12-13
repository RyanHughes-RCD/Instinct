// Boss mechanics, driven by the `mechanics` list on a boss blueprint.
// Each handler is a pure function of the battle state.

import { applyStatus, type TurnCtx } from './actions';
import { hpPct, living, other, removeStatus, type BattleState, type CombatantState } from './state';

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
      case 'sunder_on_hit':
        break;
    }
  }
  return fired;
}
