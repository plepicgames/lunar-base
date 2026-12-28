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
- Three switches, and the browser keeps each (the operator, 2026-12-27, after
  the first round on test). "Sound" is off at first and rules all sound.
  "Fancy visuals" and "Background music" are on at first. With the visuals off
  a card slides to its place in 250 ms, and nothing else moves: no row changes
  that path.
- The switches are on the table, not in the lobby: a loudspeaker for the
  sound, and a cogwheel that opens the other two.
- `prefers-reduced-motion` turns the fancy visuals off, whatever the switch
  says.
- One implementation serves both tables and both states of a switch. A row
  adds to `src/client/moments/`; it does not copy what a table has.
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

- [x] **1. Moments layer.** New events become a queue of staged effects that
  both tables can read. The "Fancy visuals" switch, in the lobby and in the
  Help dialog. A tool that
  draws the frame strip of a motion as evidence, `npm run shots:motion`. The
  first moment proves the layer: a credit change comes up as a number at the
  player's credits. Row 3 adds the coins to it.
- [x] **2. Desktop card motion.** With fancy visuals on, a card flies in an
  arc, turns over in depth and lands in a ring. It is the present `motion.ts`
  with other numbers (`moments/flight.ts`), not a second copy.
- [x] **3. Particles and credits.** One overlay canvas for sparks. Credits fly
  as coins between players, the bank and the Discard, and the credits swell as
  they change. The total itself is real text and changes at once, so it does
  not roll.
- [x] **4. Set-pieces.** A Module is stolen, credits are stolen, an action is
  blocked, Stations are exchanged, a hand is looked at. Each is stamped with a
  word on the player it happened to.
- [x] **5. Sound engine.** Web Audio, the "Sound" switch in the lobby and in
  Help, a loudspeaker before Help on the desktop table, and the unlock at the
  first press. The pipeline of the samples, `npm run assets:sounds`. Two
  sounds prove it: the switch, and your own turn. On the phone the switch is in
  Help, two taps away; row 10 gives the phone table its loudspeaker.
- [x] **6. Sound set.** 20 sounds: 19 tied to events, and the switch's own.
  No bed under them yet: a loop must be heard to be judged, and the
  implementer cannot hear. It waits for the operator's ear, as do the levels.
- [x] **6c. Settings and music.** The lobby loses its switches. The desktop
  table gets a cogwheel beside the loudspeaker, with "Fancy visuals" and
  "Background music". Fancy visuals are on at first. The music, "Regolith
  Drift", is synthesized by `npm run assets:music`. Nobody has heard it but the
  operator. Since row 10 the phone has the same two icons in the head of its
  More sheet.
- [x] **6d. Weight.** After an opinion of Codex (Astra 6.3): a Module gives as
  it lands and is heard then; a blocked action flies at a shield and is thrown
  back; a stolen card stays whole on its way; sparks are streaks and coins
  turn. The music is 144 s in three parts, and a victory has its own two
  seconds, "Touchdown".
- [x] **Slice 1 to test.** Reviewed by Codex, on test, and accepted by the
  operator: merged to `main` on 2026-12-28 (#154).

### Slice 2: rhythm, ending and phone

- [x] **7. Turn rhythm.** A turn starts, the shuttles arrive, Supply is dealt,
  the Deck is reshuffled.
- [x] **8. Ending.** The win, the Influences revealed, the round of one more
  turn each.
- [x] **9. Phone card motion.** Every card flies as a picture over the table,
  for each region of the phone table clips or scales. The Supply and Discard
  buttons of the bar are the piles, and the Supply button stands in for the
  Deck. With the fancy visuals off no card moves, as before.
- [x] **10. Phone moments.** The desktop's cast on the phone's anchors: a
  player's tab is the seat. While a sheet or the reader is open no moment is
  shown; its sound still plays. The loudspeaker and the cogwheel are in the head
  of the More sheet.
- [x] **11. Tilt and sheen.** A card held up to be read: light crosses the large
  picture once as it is shown, in the desktop's zoom view and in the phone's
  reader. In the zoom view it also leans towards the pointer, at most 7
  degrees. The cards of the table themselves do not lean: they are buttons, and
  a button that moves under the pointer is harder to press.
- [x] **Slice 2 to test.** Reviewed by Codex and a screen run, on test, and
  accepted by the operator: merged to `main` on 2026-12-28 (#163).

### Slice 3: living moon

- [x] **12. Scene shell.** The scene library loads only when the scene is on. A
  still picture stands in where WebGL or the frame rate fails. The scene is
  part of the fancy visuals and has no switch of its own. It is three.js, in a
  file of 135 kB (gzip) that the table fetches after it is drawn.
- [x] **13. The scene.** The surface, the stars, Earth on the horizon, in a
  light that suits the card art. Codex (Astra) built the picture in three
  looks, Horizon, Orbit and Dusk, and the operator chose Dusk on 2026-12-28:
  a low warm Sun and a large waning Earth at the left.
- [x] **14. Events in the scene.** The shuttles land. Your Base lights up as it
  grows. Codex (Astra) drew both. On the desk the surface of your Base is
  clear while the scene is drawn, or the place would be hidden under it. The
  phone's stage covers it: row 15.
- [ ] **15. Phone fit.** A budget for frame rate and battery, measured on a
  real phone, and the fallback tested. Done: the phone table shows the scene
  (it was drawn but hidden under the table's own picture), its text is
  readable over it, and the fallback is tested. The budget is what the shell
  holds: 30 frames a second, 1.5 device pixels to a pixel, nothing in a hidden
  tab, and back to the picture under 18 frames a second. Open: the measure on
  a real phone, at the operator's trial.
- [x] **Slice 3 reviewed.** Codex: a hidden tab made the device look slow;
  fixed. Screen run: the phone had the veil twice; fixed. Left to the
  operator: the Base on the Moon is small and a large Base of cards covers
  it; the pad's two lights are in the blue of the controls.
- [x] **16. The chart instead of the scene.** The operator refused the scene
  on test (2026-12-28): too still, glued on, and Dusk wrong on a large
  screen. Two studies (a subagent and Codex) chose the same concept: the
  table lies on a survey chart of the Moon, seen from above, in the silver
  and navy of the brand. Codex built the shader. three.js is gone. Rows 12
  to 15 describe what was built before; `docs/current/architecture.md` has
  what is there now.
- [ ] **Slice 3 to test.** Review, `deploy-test`, a trial on a real phone, the
  operator's acceptance.

## Open

- Take 1 of the phone table failed only on a real phone. Slices 2 and 3 are not
  done before that trial.
