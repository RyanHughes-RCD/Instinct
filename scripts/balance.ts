// Balance report: clear rates for every difficulty and MVP enemy type, with
// the recommended team at the band's low, boss and high levels.
//   npm run balance [-- runs]
import { DIFFICULTIES, LEVEL_POINTS, MVP_TYPES, NOVICE_STARTERS, measure, teamFor } from '../tests/balanceKit';

const N = Number(process.argv[2] ?? 12);
const pct = (c: number) => `${String(Math.round((100 * c) / N)).padStart(3)}%`;
console.log(`clears out of ${N} runs · entry unlocks · "-ans" = without the boss answer, "full" = every unlock`);
for (const d of DIFFICULTIES) {
  const lv = LEVEL_POINTS(d.id);
  console.log(`\n${d.name}: levels ${d.levels.join('–')}, boss ${d.bossLevel}`);
  for (const t of MVP_TYPES) {
    const cols: string[] = [];
    for (const [k, level] of Object.entries(lv)) {
      // Novice: the average over the three starters (each paired with Cragling).
      const starters = d.id === 'novice' ? NOVICE_STARTERS : [undefined];
      const all = starters.map((starter) => measure(t, d.id, teamFor(t, d.id, level, { starter }), N));
      const clears = all.reduce((a, s) => a + s.clears, 0) / all.length;
      const avg = all.reduce((a, s) => a + s.avgCleared, 0) / all.length;
      cols.push(`${k} L${level} ${pct(clears)} (${avg.toFixed(1)}/9)`);
    }
    const noAns = measure(t, d.id, teamFor(t, d.id, lv.boss, { answers: false, stage: 8 }), N);
    const full = measure(t, d.id, teamFor(t, d.id, lv.boss, { stage: 8 }), N);
    cols.push(`full ${pct(full.clears)}`, `full-ans ${pct(noAns.clears)}`);
    if (d.id !== 'novice') cols.push(`duo@high ${pct(measure(t, d.id, teamFor(t, d.id, lv.high, { duo: true }), N, { duo: true }).clears)}`);
    console.log(`  ${t.padEnd(10)} ${cols.join(' · ')}`);
  }
}
