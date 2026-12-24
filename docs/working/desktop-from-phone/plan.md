# The desktop table takes what the phone table does better

**Goal:** a desktop player knows whose turn it is, what is asked, what a click
costs and what the other players did, at every common window size.

The phone table shipped on 2026-12-21. Ten explorations compared the two
tables, and the ideas were rated from 1 to 10. This plan builds those rated 5
and up, but only where a row's evaluation says that the player gains by it. The
two tables stay separate
([decision 0012](../../decisions/0012-give-the-phone-its-own-table.md)): the
words and pure functions are shared, the layouts are not.

## Global constraints

- Neither the engine nor the server changes. The phone table looks and behaves
  as before; its imports may change.
- `table/` and `cards/` import nothing from `phone/`, except `Table.tsx`.
  What both need goes to `src/client/words/` or another neutral place.
- One click still answers where it does today. No row adds a confirm step.
- No page scroll and no clipped control at 1024x768, 1280x720, 1366x768,
  1440x900, 1920x1080 and 2560x1440 with two to six players. A touch tablet,
  1180x820 and 820x1180, gets this table too.
- The Base of the late game is drawn no smaller than before at any of these
  windows. `npm run shots:desk` draws and measures them.
- Colour is never the only sign. Motion stops under `prefers-reduced-motion`.
- Every accessible name of a control that sends keeps the engine's meaning.
- `docs/current/` changes in the same commit as the behaviour.

## Rows

Each row is one pull request on top of the one before. A row is evaluated
before it is built, built, and reviewed. Milestones are reviewed by looking at
the pictures of all eight windows.

- [ ] **0. Plan and pictures.** This file, `npm run shots:desk`.
- [ ] **1. Words.** The log, the buttons and the dialogs name players by name,
  not "Player 2". The decision bar says what is asked in a sentence with a
  hint, and what another player is doing, not `main_action`.
- [ ] **2. What a click does.** The tag on a card that answers says the verb and
  the price, not "Pick". The Build bar has a Turn button, plain words and a
  short Confirm, and "Do not Build" stands apart. Flip says which Stations.
- [ ] **3. Numbers and cards to read.** Orb totals for every player. The
  Influences in the game open their card. The counters' colours are readable.
- [ ] **Milestone A.** Rows 1 to 3.
- [ ] **4. Whose turn.** Your decision looks different from waiting; the player
  who decides is marked; the browser tab says so. The decision bar keeps one
  height, so the Base stands still. Another player's Base is plainly not yours.
- [ ] **5. No accident, no lost result.** A second click does not answer the
  decision that follows. The result opens at its headline and is compact.
- [ ] **6. Follow the game.** The Order and Defence dialogs show the cards and
  who played. The log names the player of a turn, marks what is new since your
  last choice, and leaves no full stop alone on a line.
- [ ] **Milestone B.** Rows 4 to 6.
- [ ] **7. Every window.** The Base gets more room in a low window. In a large
  window the hand, Supply, side panels and text grow with it. A touch tablet
  gets targets of 44 px.
- [ ] **Milestone C.** The whole, then the test environment.
