# Play Lunar Base on a phone, take 2: plan

**Goal:** the phone table of the [concept](./concept.md), built in eight rows.
A player on a phone sees a whole Base, changes between Bases, reads the hand
and every card, and answers every decision. The desktop table does not change.

Take 1 is rejected and kept on the branch `mobile/take1-reference` for
reference. This plan replaces its plan.

This plan follows the
[planning standard](https://github.com/hannosirkel/architecture/blob/main/standards/planning.md):
one row is one pull request. A row aims at 800 changed lines and 10 files. A
row that goes over carries a named override in its pull request; see the last
[open question](./concept.md#open-questions-for-the-operator).

## How a row is accepted

Take 1 passed more than 400 geometry tests and could not be used. So a row
here is done only when all four hold:

1. **The gate.** `bash scripts/validate` and `npm run check` pass. The desktop
   browser tests pass without a change to them.
2. **Behaviour tests.** The row's tests say what a tap does and does not do.
   They do not measure boxes, except a control's least size.
3. **A reviewer looks.** `npm run shots` (`e2e/phone-shots.spec.ts`, which
   the check leaves out) draws every screen the row
   names at 360x640, 390x664, 390x844 and 844x390 from the fixed games of
   `e2e/phone/games.ts`, and saves the pictures under
   `test-results/phone-shots/`. The reviewer opens each picture beside its
   mockup and answers the questions below. One "no" fails the row.
4. **The invariants.** The reviewer reads the diff for the two rules that
   protect the rest: only `CommitButton` sends, and no file outside
   `src/client/phone/` changes except the ones the row names.

### What the reviewer answers for each picture

| # | Question |
| --- | --- |
| V1 | Is the whole Base on the stage, with every card at least 48 px wide for a Base of up to 6x5 cells? |
| V2 | Can you say whose Base it is within a second, without reading small text? |
| V3 | Is the hand on screen, with a readable name under each card? |
| V4 | In the reader, can you read every printed word of the card, or its text view? |
| V5 | Is every button that sends at least 46 px high, in the lower half of the screen in portrait and in the right column on its side, and named by what it does? |
| V6 | Is anything cut off, covered, overlapping or scrolling sideways? (The answer must be no.) |
| V7 | Does it look like its mockup? Name each difference and say whether it is better or worse |

The pictures are not committed and no pixel baseline is kept: they differ
between machines. They are evidence for one review.

### The operator's phone

A real phone is tried twice: after P3, when the game is first playable, and
after P8. Each time the top pull request of the stack gets the `deploy-test`
label and the operator plays on
`https://test.plepicgames.com/play/lunar-base/`. The build goes on while the
first trial is open; what it finds becomes a fix in the row being built.

## Rows

Each row's branch starts from the row before it. Each row updates
[`architecture.md`](../../current/architecture.md) in the same commit as the
behaviour.

- [x] **P0. Concept, mockups and this plan.** `docs/working/mobile-take2/`.
  Verified by the mockups themselves and `bash scripts/validate`.
- [ ] **P1. The phone table shows a game.**
- [ ] **P2. Every card can be read.**
- [ ] **P3. Every decision can be answered.**
- [ ] **P4. Build on the stage.**
- [ ] **P5. Choices, targets and Flips.**
- [ ] **P6. Log, More and the end of the game.**
- [ ] **P7. The other screens, landscape and safe areas.**
- [ ] **P8. A whole game by touch, and the final review.**

### P1. The phone table shows a game

A player on a phone sees the seat tabs, one whole Base, the prompt as text,
and the hand. They change Bases by a tab or a swipe and pinch to zoom. Nothing
can be sent yet. The floating Help and Leave buttons of today stay until P6.

| Files | Change |
| --- | --- |
| `docs/decisions/0012-give-the-phone-its-own-table.md` | The decision: a separate phone table; only a labelled button sends |
| `src/client/phone/shell.ts`, `shell.test.ts` | Which table: the media query and the `?shell=` override |
| `src/client/table/Table.tsx` | Choose `PhoneTable` when the shell is `phone` |
| `src/client/phone/PhoneTable.tsx`, `phone.module.css` | The grid, `SeatTabs`, the stage's header, the prompt as text, `HandDock`, the short-screen rule |
| `src/client/phone/BaseCanvas.tsx`, `gestures.ts`, `ui.ts` (+ tests) | One Base fitted; tap, swipe between players, pinch and pan; the interface state |
| `e2e/phone-shots.spec.ts`, `e2e/phone/games.ts`, `e2e/phone-table.spec.ts` | The picture run and three fixed games: early, late (the game of the mockups), six seats with a 6x7 Base (the largest measured) and ten cards in hand; the behaviour tests |

Accepted when:

- At 390x844 the phone table is drawn; at 1280x720 the desktop table is, and
  every existing browser test passes unchanged.
- A tap on a tab and a swipe on the stage both show that player's Base, and
  the title names it. The "Your Base" button under the Base returns.
- A pinch zooms and "Fit" returns; a swipe while zoomed pans and does not
  change the player.
- A new view that arrives during a drag does not end the drag.
- No tap anywhere sends a message (the test counts `game.decide`).
- Pictures: the three games, your Base and an opponent's, at the four sizes, and the late game zoomed at 360x640 and 390x844.
  V1, V2, V3, V6, V7 against mockups 01, 02 and 07; at 844x390 V1 is judged in P7.

### P2. Every card can be read

A tap on any card opens the reader. Supply and the Discard open as sheets.

| Files | Change |
| --- | --- |
| `src/client/phone/Reader.tsx`, `Reader.module.css` (+ test) | The carousel by instance, the text view, both Close buttons, the "other side" of a Station |
| `src/client/phone/Sheet.tsx`, `CardGrid.tsx`, `Sheet.module.css` (+ test) | The bottom sheet with `modal-focus.ts`; the grid with names |
| `src/client/phone/NavBar.tsx` | Supply and Discard with counts |
| `src/client/phone/PhoneTable.tsx`, `ui.ts` | The overlay state; taps on hand and Base cards |

Accepted when:

- A tap on a card of the hand, of a Base, of Supply or of the Discard opens
  the reader on that card, upright; a swipe shows the next card of the same
  group; both Close buttons and Escape close it and return the focus.
- An update that takes the open card out of its group leaves the reader on
  the same card with a note, and never shows another card in its place.
- A hidden Discard shows a Deck back and no list.
- Pictures: the reader on a Module, an Agent, an Influence and a Station at
  the four sizes, the text view, Supply with 5 and 12 cards, the Discard with
  40 cards. V4, V6, V7 against mockups 03 and 05.

### P3. Every decision can be answered

`CommitButton` and its guard. The prompt gets its buttons. A generic sheet
lists the options of any kind. Card choices (Agent, Draft, Discard, Resell)
and the main action are sent from the reader. After this row a whole game can
be played, with Build as a list of labelled options until P4.

| Files | Change |
| --- | --- |
| `src/client/phone/commit.ts`, `CommitButton.tsx` (+ tests) | Rules 1 to 5 of the concept |
| `src/client/phone/decision-model.ts` (+ test) | From a view: the prompt's sentence, the cards that glow and where, the option of each card, the options without a card |
| `src/client/phone/Prompt.tsx`, `DecisionSheet.tsx` | The strip with its buttons; the generic sheet; the main-action list |
| `src/client/phone/Reader.tsx`, `HandDock`, `CardGrid`, `BaseCanvas` | The glow and the "Pick" tag; the action bar with the engine's label |
| `src/client/phone/PhoneTable.tsx`, `ui.ts` | Rule 6: when the table may move by itself |

Accepted when:

- For each of the 14 kinds a test answers the decision by taps alone and
  exactly one `game.decide` with the right ids is sent.
- A tap on a card, a tab or a place sends nothing, in any state.
- A press within 400 ms of a new decision sends nothing. A press on a button
  drawn for an older decision sends nothing. A second press sends nothing.
- An update that changes Supply while the reader shows a Supply card: the
  button of a card that left is gone, and the button of the card that stays
  still sends that card.
- With a finger down or a sheet open, a new decision opens nothing; the
  prompt changes and pulses.
- A unit test finds `onDecide` only in `commit.ts` and `PhoneTable.tsx`.
- Pictures: the prompt for each kind, the generic sheet with 3 and with 12
  options, the reader with one, two and three buttons. V5, V6, V7 against
  mockups 03, 05 and 07.
- **Then the first phone trial:** label the pull request `deploy-test`.

### P4. Build on the stage

| Files | Change |
| --- | --- |
| `src/client/phone/BuildBar.tsx` (+ test) | Price, Orbs, turn count, Back, Turn, Confirm, over `useBuild` and `build/selection.ts`, which do not change |
| `src/client/phone/BaseCanvas.tsx` | Outlines, the preview, the fit around every place, the zoom that keeps an outline at 48 px |
| `src/client/phone/PhoneTable.tsx`, `Reader.tsx` | "Build this Module" starts placing; the hand gives its room to the bar; the stage returns to your Base |

Accepted when:

- Module, place, Turn, Confirm sends the engine's option for exactly that
  placement; Back steps back; "Do not Build" is one sheet away at
  every step ("Other options…"), and no other control lies within 16 px of
  Confirm Build.
- A tap on a place or on the preview sends nothing.
- With places over 11x11 cells every outline is at least 44 px and all can be
  reached by panning.
- Pictures: picking a Module, the places, the preview with one and with three
  turns, the widest offer. V1, V5, V6, V7 against mockup 04.

### P5. Choices, targets and Flips

| Files | Change |
| --- | --- |
| `src/client/phone/DecisionSheet.tsx`, `DecisionSheet.module.css` (+ test) | The bodies: a choice with its card and text (choose one, defer, defence, order), players with counters (target, exchange), switches and Confirm (Flip), "Hide and look at the table" |
| `src/client/phone/decision-body.ts` (+ test), `StationSwitches.tsx` | Which body a decision has, from the view; the switches and Confirm of a Flip |
| `src/client/phone/PhoneTable.tsx`, `BaseCanvas.tsx`, `stage-pointers.ts` | Steal a Module on the stage; Kafka's Stations; the stage's pointers in a file of their own |
| `src/client/phone/TableSheets.tsx`, `SeenHand.tsx`, `look.ts` | The one sheet over the table; the sheet of a seen hand, which opens once |
| `src/client/phone/Prompt.tsx`, `Players.tsx`, `arrival.ts` | The prompt's way to a Base with a candidate and to the hidden sheet; the cyan edge of a candidate's tab; when a decision moves the table |
| `src/client/phone/CommitButton.tsx`, `commit.ts` | A press is forgotten when no click follows it; the buttons under a sheet or the reader are held |
| `src/client/table/Table.tsx` | Passes the event history to the phone table |

Accepted when:

- Each kind is answered by taps and sends one option; a Flip of two of six
  Stations sends the option with that set.
- A hidden sheet comes back from the prompt, and the decision is still
  answerable.
- A private look at a hand opens once and is readable card by card.
- Pictures: each body with its longest real label, six players in the target
  sheet, the Flip sheet with six Stations. V5, V6, V7 against mockup 07.

### P6. Log, More and the end of the game

| Files | Change |
| --- | --- |
| `src/client/phone/LogSheet.tsx`, `MoreSheet.tsx`, `ResultSheet.tsx`, `Standings.tsx`, `LeaveButton.tsx`, `press.ts`, `More.module.css` (+ `More.test.tsx`, `e2e/phone-more.spec.ts`) | The log by turn with card links into the reader; everyone's counters and targets, your Influences, the Influences in the game, Help, the two report links, the version, Leave game |
| `src/client/phone/Prompt.tsx`, `NavBar.tsx` | The newest sentence while you wait; Log and More on the bar |
| `src/client/table/Table.tsx`, `Help.module.css` | On the phone table Help and Leave live in More; the Result is a sheet of the phone table; "Show result" and "Back to lobby" in the prompt after the end |
| `src/client/phone/ui.ts`, `arrival.ts`, `commit.ts`, `Sheet.tsx`, `e2e/phone-rest.spec.ts` | Rule 6 with the decision that follows your own choice; a refusal and another game enable the buttons |

Accepted when:

- Leave game asks once and sends `game.leave` once. Help opens and closes by
  touch. Both report links carry the same fields as on the desktop.
- An opponent's Influences never show before the result.
- The Result can be read, closed, reopened, and left for the lobby.
- A second tap on a prompt button opens nothing when the turn passes.
- Pictures: Log with 200 events, More with two and six players, the Result
  with one and two winners. V5, V6, V7 against mockup 07.

### P7. The other screens, landscape and safe areas

| Files | Change |
| --- | --- |
| `src/client/index.html`, `src/client/styles/global.css` | `viewport-fit=cover`; `dvh` with `vh` as the fallback |
| `src/client/screens/*.module.css`, `Shell`, `ReportLink.module.css` | Name, Lobby and Waiting under 768 px: 44 px controls, safe-area padding. Rules inside a media query only |
| `src/client/phone/*.module.css`, `Reader.tsx` | Landscape: two columns, the side sheet, the reader with text beside the card; safe-area insets on the bar, the sheets and the reader |

Accepted when:

- The desktop browser tests pass unchanged.
- A player can enter a name, create a game, wait and start on a phone by
  touch, at the four sizes.
- At 844x390 every flow of P1 to P6 works.
- Turning the phone with a sheet open, either way, leaves its title, Close and
  every option in reach.
- Pictures: every screen outside the table at the four sizes; the table, the
  reader, a sheet and Build in landscape. V2 to V7 against mockup 06.

### P8. A whole game by touch, and the final review

| Files | Change |
| --- | --- |
| `e2e/phone-game.spec.ts` | A whole game against the real server and the built-in players, by taps alone, at 390x664 and 844x390, to the Result |
| `docs/current/architecture.md`, `docs/current/overview.md` | The phone table described in full; "No phone layout" removed |
| Fixes | What the two reviews and the first phone trial found |

Accepted when:

- The game spec passes three times in a row.
- One review of the whole stack by the reviewer of P1 to P7, with every
  picture of every row drawn again from the top of the stack.
- **Then the second phone trial:** label the top pull request `deploy-test`.

## How the work is run

**Choice: this session coordinates. Opus subagents build, Fable reviews.**

| Option | Verdict |
| --- | --- |
| Gas City, `task-branch`, one row at a time | Not chosen. Its loop is build, then a code review by a text reviewer. It has no step in which someone looks at the screen, and that missing step is why take 1 failed. Adding one means changing the formula for eight rows |
| This session with subagents | Chosen. The coordinator can hand pictures to the reviewer and fixes back to the builder in one loop, and the rows depend on each other in order, so a queue gains nothing |
| Separate Claude Code sessions | Not chosen. Nothing shares the pictures and the verdicts between them |

Steps for each row, P1 to P8:

1. **Build.** One Opus subagent in its own worktree
   `~/app/.worktrees/lunar-base/mobile-take2-pN`, on a branch
   `mobile/take2-pN-<slug>` from the row before. Its brief is the concept,
   the row, and the mockups to match. It writes the failing tests first, runs
   `habit-hooks` and `bash scripts/validate`, draws the pictures, and commits.
   It does not push.
2. **Gate.** The coordinator runs `npm run check`. One check at a time: the
   browser tests use port 4791.
3. **Review.** A fresh Fable subagent gets the branch, the row, the mockups
   and the folder of pictures. It opens every picture, answers V1 to V7 with
   the picture's name as evidence, and reads the diff for the invariants. It
   returns PASS, or a numbered list of fixes.
4. **Fix.** The same builder gets the list. At most three rounds; then the
   coordinator stops and asks the operator.
5. **Publish.** The coordinator pushes and opens the pull request on the row
   before it, with the pictures' verdict in its body and any size override
   named.

P4, P5 and P6 change different files apart from `PhoneTable.tsx` and may be
built side by side after P3 when the coordinator wants the time; the default
is one after the other. Before the second phone trial the coordinator may ask
Gas City's `lunar-base/codex-lead` for one code review of the whole stack, as
a second opinion from another model.

Fable is called for design at four points: each row's review; any change to
the concept that a review or a trial asks for; the first phone trial's
findings; the final review of P8.

## Not in this plan

| Left out | Why |
| --- | --- |
| The tablet | It keeps the desktop table. Take 1 measured it as close to usable; it is its own work |
| Card motion on the phone table | The concept replaces it with a pulse |
| The plain table | It stays a debugging aid at `?plain=1` |
| A change to the engine, the protocol or the server | The phone table draws the same view and sends the same messages |
