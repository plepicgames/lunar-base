# The table comes alive

**Goal:** a player sees and hears every event of a game as its own moment, on
the desktop and on the phone. A living moon behind the table was part of the
goal and was left out (slice 3). The rules, the engine, the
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

### Slice 3: living moon — left out

The operator decided against a moving background on 2026-12-28. Nothing of
this slice is on `main`, and its branches are deleted. The code can still be
read in the pull requests: #164 to #167 and #169 are the rows, and #168
(closed, not merged) is the whole slice.

What was built:

- **A shell** (`src/client/scene/Scene.tsx`, #164). With the fancy visuals on
  and no wish for less motion, it fetched the picture as a file of its own and
  drew it on a canvas fixed behind the table, `aria-hidden`, that took no
  press. At most 30 frames a second, 1.5 device pixels to a pixel, nothing in
  a hidden tab. The table kept its own picture without WebGL, when the
  context was lost, and when fewer than 18 frames a second were drawn in the
  four seconds after the first 1.5.
- **A scene of the Moon** (#164, three.js 0.188.0, 135 kB gzip, built by
  Codex): the ground with craters, the stars and Earth in three looks,
  Horizon, Orbit and Dusk. The operator chose Dusk.
- **The game in the scene** (#165): your Base stood under the skyline with a
  lit habitat for each Module, and a shuttle landed beside it for each player
  the shuttles paid. The table told the scene through a small module that
  held no three.js.
- **The phone** (#166): the phone table gave its own picture up for the scene,
  and its panels were made clearer or darker so that the text stayed readable.
- **Review fixes** (#167): time in a hidden tab no longer counted as missed
  frames; the phone had the veil twice.
- **A chart in place of the scene** (#169, plain WebGL, no library, built by
  Codex): the ground of the Moon from above as thin silver contour lines on
  the table's navy, with a pool of moonlight and small stars. The ground
  changed slowly. The moonlight went to the player whose turn started, the
  ground rose under your Base, a ring spread where a Module landed, and the
  shuttles' courses were plotted.

Why it was left out:

- The scene was refused on test: too still, glued on, and its dusk light wrong
  on a large screen. Two studies found the causes: a landscape in perspective
  behind flat cards, with a horizon that cut through the table; no light
  shared with the cards; a Base of 40 px; nothing that moved where the player
  looked.
- The chart answered those points, and the operator decided against moving
  lines behind the cards as well.

Kept for another time:

- A view from above has no horizon to cut through the table.
- The brand's own look is navy, silver lines and sparkle stars, not a
  landscape.
- The test browser draws WebGL in software. Motion and frame rate can only be
  judged on a real device, and a browser test with the fancy visuals on must
  keep such a picture from loading, or it runs too slowly.
- Text over a moving picture needs its contrast measured against the
  brightest frame; axe cannot judge it.
