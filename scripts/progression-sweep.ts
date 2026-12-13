import { runBot } from '../tests/progressionBot';
for (const starter of ['emberwyrm', 'sporeling', 'mantiss']) {
  const row: string[] = [];
  for (let i = 0; i < 6; i++) {
    const r = runBot({ starter, start: Date.UTC(2026, 0, 5 + i, 9 + i * 3, 17 * i, 0), minutes: 150 });
    row.push(`${r.party3At ?? '-'}/${r.ownedAtParty3 ?? '-'}`);
  }
  console.log(starter.padEnd(10), row.join('  '));
}
