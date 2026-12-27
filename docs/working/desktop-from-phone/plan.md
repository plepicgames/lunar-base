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

- Rows 0 to 13 change neither the engine nor the server, and leave the phone table
  as it was except where a row says so. Rows 24 and 25 add rules, so they do.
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

Each row is one or more pull requests, each on top of the one before. A row is evaluated
before it is built, built, and reviewed. Milestones are reviewed by looking at
the pictures of all eight windows.

- [x] **0. Plan and pictures.** This file, `npm run shots:desk`.
- [x] **1. Words.** The log, the buttons and the dialogs name players by name,
  not "Player 2". The decision bar says what is asked in a sentence with a
  hint, and what another player is doing, not `main_action`.
- [x] **2. What a click does.** The tag on a card that answers says the verb and
  the price, not "Pick". The Build bar has a Turn button, plain words and a
  short Confirm, and "Do not Build" stands apart. Flip says which Stations.
- [x] **3. Numbers and cards to read.** Orb totals for every player. The
  Influences in the game open their card. The counters' colours are readable.
- [x] **Milestone A.** Rows 1 to 3.
- [x] **4. Whose turn.** Your decision looks different from waiting; the player
  who decides is marked; the browser tab says so. The decision bar keeps one
  height, so the Base stands still. Another player's Base is plainly not yours.
- [x] **5. No accident, no lost result.** A second click does not answer the
  decision that follows. The result opens at its headline and is compact.
- [x] **6. Follow the game.** The Order and Defence dialogs show the cards and
  who played. The log names the player of a turn, marks what is new since your
  last choice, and leaves no full stop alone on a line.
- [x] **Milestone B.** Rows 4 to 6.
- [x] **7a1. Supply beside the Base.** In landscape, from 1024 px wide, Supply is
  a column at the right of the Base with the piles in it, and the Base has the
  height that is won. In portrait it stays a strip over the cards. The buttons of
  the Base are in its heading row.
- [x] **7a2. Hand and text.** The window sets the size of the cards in the hand
  and in Supply, and larger windows have larger text. The tags hang over the top
  edge of a card. A hand of about 20 cards is accepted as it is.
- [x] **7b. Portrait tablet and rail.** Three opponents, or four, are in one row on
  an upright tablet, and no choice on a player moves the Base. Six long names,
  their targets and both sides of a Station fit in the rail. The small Bases take
  its spare height.
- [x] **7c. Touch.** With a finger the controls around the cards take a press on 44
  px, and the bar of 48 px has buttons of 40 px. Cards, card names in the log, the
  rules in Supply and the links of the footer keep their size. The late Base keeps
  its size too, also on a low tablet of 1024x768 or 1180x750.
- [ ] **Milestone C.** The whole, then the test environment. The whole is reviewed
  and ready; the test environment and a real iPad are left.

The rows below follow a review against the interface rules: an axe scan of every
screen, and players who used only the screen.

- [x] **8. What the rules ask of the desktop table.** The table says what wins, in
  the words the phone uses, and the counters say what they count. The names of the
  Influences take a press on 24 px. What a button shows is in its accessible name.
  A Flip of two asks for the second Station.
- [x] **9. Names and signs on the phone.** Accessible names hold the words that are
  drawn. With six players a sign stands beside each coloured number.
- [x] **10. The axe scan is part of the browser check.** Every screen, on the phone
  and on the desktop, with no violation.
- [x] **11. A dialog can be set aside.** Order, Defence and the choice dialogs let the
  player look at the table before they answer.
- [x] **12. Zoom.** The table can be used at 200 % and at 400 %.
- [x] **13. Tokens.** Sizes of space and text and radii come from the tokens.
- [x] **14 to 22. Parity.** What the review of both tables found: the same titles,
  warnings and words for each decision, whole cards in every dialog, a log that
  follows the reader, and code or tests that were there twice.
- [x] **23. Played by the screen alone.** Two players who saw only the screen found
  words that misled them; the log, the Build and the Main Action say it now.
- [x] **24. House rules.** Whoever creates a game chooses two goals at once, a bigger
  base, no Influence victory, or any of these together (R15.1 to R15.4).
- [x] **25. One more turn.** After a victory a button gives each player one more turn,
  and then all are counted once more (R15.5 to R15.9).
- [x] **26. Once.** The last sentences and code that the two tables still had twice.
- [x] **Milestone D.** Parity of the two tables: what a player can see and do on each,
  and code that is there twice or is more than it needs to be.

Left for a plan of its own, because the engine does not send the facts: who or what
forced a discard, a Resell or a change of Credits; why a price falls; what a Resell
pays; how far a choice of several steps is.
