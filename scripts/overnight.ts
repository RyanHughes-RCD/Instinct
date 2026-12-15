// Dev tool: what a fresh pair does overnight on auto-repeat.
// Usage: npm run overnight -- [starter] [level] [hours] [difficulty] [duo|full]
import type { DifficultyId } from '../src/data/expeditions';
import { describeAway, overnight } from '../tests/overnightKit';

const [starter = 'emberwyrm', level = '6', hours = '7', difficulty = 'novice', duo = 'duo'] = process.argv.slice(2);
for (let k = 0; k < 6; k++) {
  const { store, summary } = overnight({ starter, level: Number(level), hours: Number(hours), difficulty: difficulty as DifficultyId, duo: duo !== 'full', start: k * 7_777_777 });
  console.log(describeAway(store, summary));
}
