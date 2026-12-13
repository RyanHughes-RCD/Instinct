// Headless run of the Behemoth debug scenario: `npm run behemoth [seed] [--log]`.
import { BEHEMOTH_SEED, behemothScenario } from '../src/data/scenarios';
import { runBattle } from '../src/sim/battle';
import { formatBattle } from '../src/sim/logFormat';

const args = process.argv.slice(2);
const seed = Number(args.find((a) => /^\d+$/.test(a)) ?? BEHEMOTH_SEED);
const showLog = args.includes('--log');
for (const swap of [true, false]) {
  const { player, enemy } = behemothScenario(swap);
  const r = runBattle(player, enemy, seed);
  const text = formatBattle(r);
  console.log(`\n=== ${swap ? 'WITH' : 'WITHOUT'} tank swap (seed ${seed}) ===`);
  console.log(showLog ? text : text.split('\n').slice(-1)[0]);
}
let w = 0, l = 0;
for (let sd = 1; sd <= 50; sd++) {
  if (runBattle(...Object.values(behemothScenario(true)) as [any, any], sd).winner === 'player') w++;
  if (runBattle(...Object.values(behemothScenario(false)) as [any, any], sd).winner === 'enemy') l++;
}
console.log(`\nSeeds 1–50: with swap won ${w}/50, without swap lost ${l}/50`);
