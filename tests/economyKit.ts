// A week of normal play for the M10 Moonstone economy check: two check-in
// sessions a day (30 minutes each, mornings and evenings), the run left on
// auto-repeat in between.
import { runBot } from './progressionBot';

const MIN = 60_000;
export type EconomyDay = { day: number; earned: number; rank: number; clears: string[] };

export function weekPlay(starter: string, days = 7, start = Date.UTC(2026, 0, 5, 7, 0, 0)): { days: EconomyDay[] } {
  const out: EconomyDay[] = [];
  runBot({
    starter, start, minutes: days * 24 * 60,
    // Sessions at 7:00 and 19:00, 30 minutes each, a check every 3 minutes.
    activeMin: 30, idleMin: 12 * 60 - 30, activeEvery: 3,
    onCheck: (m, store) => {
      const day = Math.floor(m / (24 * 60)) + 1;
      const st = store.state;
      const row = { day, earned: st.banners.earned, rank: st.tamer.rank, clears: [...new Set(Object.values(st.bossClears).flat())] };
      if (out[out.length - 1]?.day === day) out[out.length - 1] = row;
      else out.push(row);
    },
  });
  void MIN;
  return { days: out };
}
