# What is left after the desktop table took the best of the phone

The [plan](./plan.md) is built and merged. This file keeps what its reviews
found and did not fix, so that the next piece of work does not have to find it
again. Nothing here is scheduled. Checked against `main` on 2026-12-27.

**Suggested first:** [the facts that the engine does not send](#1-facts-that-the-engine-does-not-send).
It is what players who saw only the screen stumbled over most.

## 1. Facts that the engine does not send

Both tables can only show what the view and the events hold. Each of these needs
a change to the engine and the protocol first, and then words on both tables.

| What a player cannot learn | Where it shows |
| --- | --- |
| Who or what forced a discard, a Resell or a change of Credits | "Resell a card" comes without a cause; own Credits change without a reason |
| Why a price falls | The same card costs 3 and then 2 |
| What a Resell pays | The choice does not name the gain |
| How far a choice of several steps is | Two Resells in a row look like the same question twice |
| Who asked for one more turn each | The event has no seat; the log says "The game goes on: one more turn each." |

## 2. Questions about play

These work as built. Each is a choice that someone may want to make again after
more games.

- **One more turn has no confirmation.** One press by any seated player starts the
  round for all, and it can cost the winner the victory. The rule stands in Help
  only. A line beside the button, or a confirmation for the one who presses,
  would say it in time.
- **The last count of that round shows every hand of four Influences**, also of
  players who do not win, and the game can go on after it.
- **Two goals with the bigger base is long.** With six built-in players the median
  is about 82 turns, against 34 without house rules; the longest was 204, with all
  three rules. The lobby does not say so.
- **One click sends on the desktop, before the card is read.** Decision
  [0012](../../decisions/0012-give-the-phone-its-own-table.md) chooses this. A
  tablet gets the desktop table and has no hover, so it is the place to judge it.
  The first phone table (take 1, not merged) had an answer for it: a mouse click sends at
  once, and a tap opens the card with one labelled button that sends. It read the
  event's `pointerType`, not the width, so a laptop with a touch screen gets both. The
  button ignored a press in the first 400 ms after it appeared or changed.
- **Nobody is told who leads**, and "Discard all your cards" has no warning at
  Confirm.
- **Flat, wide Bases have cards up to 25 % smaller** at 1280 to 1440 px wide, in
  exchange for larger ones in ordinary Bases.

## 3. Known faults, small

- At 568x320 the title of another player's Base is squeezed. Older than this work.
- Player names of about 20 letters that differ in few places can look alike on a
  target button or a Flip switch. The accessible name is whole.
- In a hand of about 20 cards the tags are hard to read.
- Confirm stays enabled when a player moves their own Base until the placed Module
  is out of view.
- A game that was open in a tab from before a deploy stands still once a house
  rule or an extra round appears. A reload cures it. The protocol version was not
  raised.
- The names of the piles say "1 cards" to a screen reader.
- While the screen is locked (reconnecting), keys still reach the table: `?` opens Help,
  which is still open when the game is back, and Escape takes back a step of a Build.
  Nothing is sent. `Help.tsx` and `Build.tsx` listen on the document, which the lock does
  not reach.
- A finger held on a card of the desktop table while the connection drops opens the
  card's view on the locked screen. It closes when the finger lifts and sends nothing.

## 4. Code

The final review gave the code 6 of 10. Its main point is a risk, not a
duplicate: **four guards against an accidental press** (`table/desk-choice.ts`,
`phone/press.ts`, `settling.ts`, `cards/still-pointer.ts`, about 440 lines) must
each be taught every new state. The faults of the "one more turn" row came from
there. Look at them before the next feature that adds a state.

| Left as it is | Why, or what it would take |
| --- | --- |
| The arming of a new dialog and of a new decision on the desktop, written twice | One calculation and one marker; the waits differ on purpose. Medium risk |
| Placement of the Base, on both tables | Share it beside `layoutOf`; about 20 lines |
| The phone's Base is fitted twice after a resize | Keep one owner; medium risk |
| Media queries of the desktop subscribe again on every render | Use the phone's stable subscription |
| Supply compares its measures as JSON | Compare the fields |
| The phone's reader reads the card catalogue itself | Use `cardType` of `cards.ts` |
| The facts of a problem report, put together twice | One pure function |
| Build works out the same placements several times | One index for each decision; no fault known |
| Two Leave dialogs | Saves 0 to 10 lines; the warning is shared already |
| Shared modules that lie under `table/` | The phone imports them; moving them is churn |

## 5. Checks

- **Not tested by anyone or anything here:** Safari, a screen reader, the zoom of a
  real browser, and an iPad. The tests imitate zoom with small windows.
- Chromium's imitation of a phone cannot show these, so look at them by hand on an iPhone
  in Safari and an Android phone in Chrome, upright and on its side: the browser's bars
  as they show and hide, the notch and the home bar, the menu of a long press, a double
  tap, a pull to reload, and the keyboard over the Name field.
- Measure sideways scroll with `clientWidth`, never `innerWidth`. A phone, and
  Chromium's imitation of one, widens `innerWidth` with the page: with a part 600 px wide
  on a 390 px screen both numbers are 600, and the check passes whatever it measures.
- `src/bots/builtin/index.test.ts` has a limit of 20 s and passes it on a busy
  machine. Alone it takes about 7 s.
- The browser tests of a pull request run in three parts, 5 to 8 minutes each. The
  `Release` workflow still runs them in one piece.
- `habit-hooks` cannot finish: `knip` and `ts-morph` are not in `package.json`.
- `e2e/table-layout.spec.ts` is long and was not split.
