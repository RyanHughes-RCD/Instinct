// Dev tool: print what the progression bot does in its first hours.
import { runBot } from '../tests/progressionBot';

const starter = process.argv[2] ?? 'emberwyrm';
const r = runBot({ starter, minutes: Number(process.argv[3] ?? 150) });
for (const l of r.log) console.log(String(l.t).padStart(4), l.text);
const st = r.store.state;
console.log({ party3At: r.party3At, owned: r.ownedAtParty3, rank: st.tamer.rank, xp: st.tamer.xp, seeds: st.tamer.seeds, roster: st.roster.map((c) => `${c.speciesId}${c.level}`).join(' '), eggs: st.eggs.length, clears: st.bossClears });
