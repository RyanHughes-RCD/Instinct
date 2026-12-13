// Plain-language log lines, e.g.
// "t42 Sporeling → Habit 2 (ally_hp_below 40) → Mend on Bramblehorn (+18 HP)".
// Pure string formatting; no DOM.

import { moveDef } from '../data/moves';
import type { BattleResult, LogEvent } from './battle';
import type { BattleState } from './state';

function nameOf(state: BattleState, id: string): string {
  return state.combatants.find((c) => c.id === id)?.name ?? id;
}

function actionName(action: string): string {
  const m = moveDef(action);
  if (m) return m.name;
  if (action.startsWith('emit_')) return `Emit ${action.slice(5)[0].toUpperCase()}${action.slice(6)}`;
  return action.length ? action[0].toUpperCase() + action.slice(1) : action;
}

export function formatEvent(e: LogEvent, state: BattleState): string {
  const actor = state.combatants.find((c) => c.id === e.actorId);
  const who = actor?.name ?? e.actorId;
  let why: string;
  if (e.action.startsWith('(')) why = '';
  else if (e.habitIndex === null) why = ' → default';
  else {
    const h = actor?.habits[e.habitIndex];
    const isInstinct = actor && e.habitIndex < actor.instinctCount;
    const label = h ? `${h.condition}${h.param !== undefined ? ' ' + h.param : ''}` : 'Mimic copy';
    why = ` → ${isInstinct ? 'Instinct' : `Habit ${e.habitIndex + 1}`} (${label})`;
  }
  const targets = e.targetIds.length ? ` on ${e.targetIds.map((id) => nameOf(state, id)).join(', ')}` : '';
  const res = e.results
    .filter((r) => r.hpDelta !== 0 || r.statusesAdded.length)
    .map((r) => {
      const parts: string[] = [];
      if (r.hpDelta) parts.push(`${r.hpDelta > 0 ? '+' : ''}${r.hpDelta} HP`);
      if (r.statusesAdded.length) parts.push(r.statusesAdded.map((s) => `+${s}`).join(' '));
      return `${nameOf(state, r.targetId)} ${parts.join(' ')}`;
    });
  const sig = e.signalsEmitted.length ? ` [Signal: ${e.signalsEmitted.join(', ')}]` : '';
  const notes = e.notes.length ? `  · ${e.notes.join(' · ')}` : '';
  return `t${String(e.tick).padStart(3, ' ')} ${who}${why} → ${actionName(e.action)}${targets}${res.length ? ` (${res.join('; ')})` : ''}${sig}${notes}`;
}

export function formatBattle(r: BattleResult): string {
  const lines = r.log.map((e) => formatEvent(e, r.finalState));
  const hp = r.finalState.combatants
    .map((c) => `${c.name} ${c.alive ? `${c.hp}/${c.maxHp}` : 'fainted'}`)
    .join(', ');
  lines.push(`Result: ${r.winner === 'player' ? 'WON' : r.timedOut ? 'LOST (timeout)' : 'WIPED'} at tick ${r.ticks} — ${hp}`);
  return lines.join('\n');
}
