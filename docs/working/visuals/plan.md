# The table comes alive

**Goal:** a player sees and hears every event of a game as its own moment, on
the desktop and on the phone, over a living moon. The rules, the engine, the
server and the protocol do not change
([decision 0013](../../decisions/0013-show-events-as-moments.md)).

The operator approved this plan on 2026-12-27.

## How the work is run

- One Claude Code session (Fable) implements every row, in a worktree at
  `~/app/.worktrees/lunar-base/<row>`. One row is one pull request, aimed at 800
  changed lines and 10 files.
- A row merges into its slice branch (`visuals/slice-1`, `-2`, `-3`) when
  `npm run check` passes. No row merges into `main`: a merge there deploys live
  and ends the games in progress.
- The Codex command line, model Astra, reviews each slice as a whole on its
  slice pull request. Must-fix findings are fixed on the slice branch.
- A reviewed slice pull request gets the `deploy-test` label. The operator
  tries it on the test environment.
- Only the operator's acceptance merges a slice into `main`. What the operator
  rejects becomes fix rows on the same slice branch.
- A slice pull request is larger than the size gate. It is a merge of rows that
  each kept the gate, and its body says so.

## Global constraints

- No row changes `src/engine`, `src/server`, `src/bots` or `src/protocol`.
- No effect blocks input. A control is at its final place from the start, as
  today, and a flying picture lets every press through.
- `prefers-reduced-motion` turns motion off. An "Effects" switch and a "Sound"
  switch do the same by hand, and the browser keeps both. Sound is off until
  the first press.
- An effect shows only an event that the player's seat was sent. Motion and
  sound never tell what the view hides.
- Each effect says what happened: who, what, from where, to where. None is
  decoration alone. Colour and sound are never the only sign.
- `table/` and `cards/` import nothing from `phone/`, except `Table.tsx`. What
  both tables need lives in `src/client/moments/`.
- The first render and a restored history show no effect and play no sound.
- Evidence in each row's pull request: the pictures at 390 and 1440 px, the
  axe-core scan, a fresh agent's screen run, and a frame strip of each new
  motion.
- `docs/current/` changes in the same commit as the behaviour.
- A file that the image needs goes in the `Dockerfile`, `.dockerignore` and the
  `paths` list of `release.yml`.

## Rows

- [x] **0. Plan.** This file and decision 0013.

### Slice 1: desktop moments and sound

- [ ] **1. Moments layer.** New events become a queue of staged effects that
  both tables can read. The "Effects" switch. A tool that draws the frame strip
  of a motion as evidence.
- [ ] **2. Desktop card motion.** A card flies in an arc, turns over in depth
  and lands, on the present `motion.ts`.
- [ ] **3. Particles and credits.** One overlay canvas. Credits fly as coins
  between seats, and the counters roll to their new number.
- [ ] **4. Set-pieces.** A Module is stolen, credits are stolen, an action is
  blocked, Stations are exchanged, a hand is looked at.
- [ ] **5. Sound engine.** Web Audio, the "Sound" switch and a volume that the
  browser keeps, and the unlock at the first press.
- [ ] **6. Sound set.** About 15 to 20 sounds tied to events, and a quiet bed
  under them.
- [ ] **Slice 1 to test.** Review, `deploy-test`, the operator's acceptance.

### Slice 2: rhythm, ending and phone

- [ ] **7. Turn rhythm.** A turn starts, the shuttles arrive, Supply is dealt,
  the Deck is reshuffled.
- [ ] **8. Ending.** The win, the Influences revealed, the round of one more
  turn each.
- [ ] **9. Phone card motion.** New: the phone table moves no card today.
- [ ] **10. Phone moments.** Rows 3, 4, 7 and 8 fitted to the phone's stage and
  sheets.
- [ ] **11. Tilt and sheen.** A card tilts under the pointer and in the reader.
- [ ] **Slice 2 to test.** Review, `deploy-test`, a trial on a real phone, the
  operator's acceptance.

### Slice 3: living moon

- [ ] **12. Scene shell.** The scene library loads only when the scene is on. A
  still picture stands in where WebGL or the frame rate fails.
- [ ] **13. The scene.** The surface, the stars, Earth on the horizon, in a
  light that suits the card art. The row starts with two or three still
  mock-ups, and the operator chooses.
- [ ] **14. Events in the scene.** The shuttles land. Your Base lights up as it
  grows.
- [ ] **15. Phone fit.** A budget for frame rate and battery, measured on a
  real phone, and the fallback tested.
- [ ] **Slice 3 to test.** Review, `deploy-test`, a trial on a real phone, the
  operator's acceptance.

## Open

- The look of the scene is the least sure part; row 13 settles it with
  mock-ups.
- Take 1 of the phone table failed only on a real phone. Slices 2 and 3 are not
  done before that trial.
