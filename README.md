# Instinct

A mobile-first idle creature-collecting game where you script your creatures' habits and watch them fight. See `DESIGN.md` for the full spec and `DECISIONS.md` for interpretation notes.

## Develop

```bash
npm install
npm run dev        # app at http://localhost:5173 (sim debug page at #debug)
npm test           # Vitest: determinism, budget, habits, grid, sim rules, expeditions, saves, progression
npm run progression -- mantiss   # what the progression bot does in its first hours (starter optional)
npm run behemoth   # headless Behemoth fight; add --log for the full log, or a seed
npm run build      # typecheck + production build to dist/
```

Pushes to `main` deploy `dist/` to GitHub Pages via `.github/workflows/deploy.yml`.

The game saves to `localStorage` (`instinct-save`, version 2; version 1 saves from M2–M4 are migrated). Export/import and dev tools (Seeds, rank up, boss clears, the level-12 sandbox) are on the Tamer tab.

## Layout

- `src/data/` — all content (species, moves, roles, families, bosses, enemies, expeditions, conditions, targets, unlocks, progression, evolutions, the Den, wild eggs, onboarding).
- `src/sim/` — the pure, deterministic battle simulator (no DOM, no `Math.random`).
- `src/game/` — game rules outside battle: expeditions, the time-ordered advance loop (encounters, hatches, scouting, Bond Hearth), progression (rank, unlocks, XP, Bond, evolution), the Den, eggs and Wild Habits, onboarding, replay and re-sim, saving, habit validation, party placement, store.
- `src/ui/` — battle canvas, screens (starter pick, Expedition, Map, Party, Den, Habit Editor, Replay, Tamer), the creature card and other components.
- `src/debug/` — the M1 sim debug page (`#debug`).
- `tests/` — Vitest suites, plus `progressionBot.ts`, a bot that plays a fresh save (used by the M5 acceptance test).
