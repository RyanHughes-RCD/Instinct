# Instinct

A mobile-first idle creature-collecting game where you script your creatures' habits and watch them fight. See `DESIGN.md` for the full spec and `DECISIONS.md` for interpretation notes.

## Develop

```bash
npm install
npm run dev        # app at http://localhost:5173 (sim debug page at #debug)
npm test           # Vitest: determinism, budget, habits, grid, sim rules, expeditions, saves
npm run behemoth   # headless Behemoth fight; add --log for the full log, or a seed
npm run build      # typecheck + production build to dist/
```

Pushes to `main` deploy `dist/` to GitHub Pages via `.github/workflows/deploy.yml`.

The game saves to `localStorage` (`instinct-save`). Export/import is on the Tamer tab.

## Layout

- `src/data/` — all content (species, moves, roles, families, bosses, enemies, expeditions, conditions, targets, unlocks).
- `src/sim/` — the pure, deterministic battle simulator (no DOM, no `Math.random`).
- `src/game/` — game rules outside battle: expeditions and offline catch-up, replay and re-sim, saving, unlock stub, habit validation, party placement, store.
- `src/ui/` — battle canvas, screens (Expedition, Map, Party, Habit Editor, Replay, Tamer) and components.
- `src/debug/` — the M1 sim debug page (`#debug`).
- `tests/` — Vitest suites.
