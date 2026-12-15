// Dev tool: how many Moonstones a fresh save earns in its first week of
// normal play (two sessions a day, the run auto-repeating in between).
// DESIGN.md M10: "a fresh save can afford its first 10-pull in about a week".
import { PULL_COST } from '../src/data/banners';
import { weekPlay } from '../tests/economyKit';

const starter = process.argv[2] ?? 'emberwyrm';
const r = weekPlay(starter, Number(process.argv[3] ?? 7));
for (const d of r.days) console.log(`day ${d.day}: ${String(d.earned).padStart(5)} Moonstones  rank ${d.rank}  clears ${d.clears.join(' ')}`);
const day = r.days.find((d) => d.earned >= PULL_COST.ten)?.day ?? null;
console.log({ starter, firstTenPullDay: day, total: r.days[r.days.length - 1].earned });
