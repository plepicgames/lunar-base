# Play Lunar Base on a phone

**Goal:** A player can play a whole game of Lunar Base on a phone or a tablet,
by touch alone. Every screen fits the screen. Every card can be opened by a
touch to read it and closed by a touch, from every part of the table. The
desktop table stays as it is.

Status on 2026-12-20: rows M1 to M13 are built as a stack of branches and not
merged. Open before the merge: the game on real phones, by hand (see
[Verification matrix](#verification-matrix)). M14 to M19 are built on top of
them.

The operator's words: "Currently the game is not playable on mobile. Components
don't fit screen. Deliver plan to build mobile view so that it is playable on
most devices. Cards open/close to touch for examination, zoom works regardless
of panes."

This plan follows the
[planning standard](https://github.com/hannosirkel/architecture/blob/main/standards/planning.md):
one row is one pull request, at most 800 changed lines and 10 files.

## Where the work starts

[`architecture.md`](../../current/architecture.md#behaviour) says it plainly:
"Designed for a desktop window of 1280 x 720 or larger and usable down to 1024
wide. No phone layout." The picture table has two arrangements: three columns
from 1,024 px wide, and a stacked one below that. The stacked one was made
for a narrow desktop window, not for a phone.

## Findings

Measured on 2026-12-20 at commit `e7ebc62`, with the built client, a real
server and seeded non-human players. The browser was the Chromium of the
pinned `@playwright/test` 1.66.0, with `isMobile`, `hasTouch` and a phone or
tablet user agent. Each viewport ran: name, lobby, waiting, a four-seat game
with a Draft, a Build and the dialogs, the plain table, the result, and a
six-seat table. Touches were real touch events.

The 172 screenshots and the seven measurement files are evidence of the
audit and are not in the repository. A finding names its screenshot as
`<viewport>-<step>`. Row M1 puts the same measurements into the browser tests,
so every finding below can be reproduced from the repository.

### The table at each viewport

"Base scale" is the factor `BaseView` draws a 90 px grid cell at. "Place" is
the size of one outline a player must press to place a Module.

| Viewport | Base region | Base scale | Place | Decision bar | Log | Hand region | Six seats |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 360x640 | 40x128, below the screen | -0.11 | 5x5 px | 16 px high | 24 px high | 7 px wide, partly below the screen | Everything but the opponents is below the screen |
| 375x667 | 55x128, below the screen | -0.03 | 1x1 px | 16 px | 24 px | 22 px wide, partly below | Same |
| 390x844 | 66x304, below the screen | 0.03 | 2x2 px | 16 px | 24 px | 37 px wide | Same |
| 412x915 | 88x288, below the screen | 0.16 | 7x7 px | 49 px | 24 px | 59 px wide | Base and hand below the screen |
| 844x390 | 524x110 | 0.16 | 15x15 px | 16 px | 24 px | 491 px wide, half below | Everything but the opponents is below |
| 768x1024 | 444x288 | 0.76 | 69x69 px | 68 px | 397 px | 415 px wide | Base below the screen |
| 1280x800 | 808x443 | 1.40 | 103x103 px | 28 px | 597 px | 808 px wide | Fits |

At 360 and 375 px the Base viewport is narrower than its own padding, so the
fit is negative and the cards are drawn mirrored.

### Problems

| # | Problem | Evidence |
| --- | --- | --- |
| F1 | **The table cannot be played under 768 px wide.** The grid keeps a 16rem log column, so Supply and Base share a column 40 to 88 px wide. The opponents take the top 450 to 800 px. The board scrolls inside itself, and its content lies under the opponents | `390x844-08-table-mid`, `360x640-08-table-mid`, `390x844-21-table-six-seats` |
| F2 | **A Module cannot be placed.** A place outline is 1 to 15 px wide on a phone. The Base buttons (+, -, Fit) are 27x30 px and off the left edge. "Look at the other side of your Station" is 5x1 px | `390x844-07-build-2-place`, `844x390-07-build-2-place` |
| F3 | **The decision bar is 16 px high** with up to 196 px of content, because the bar has `max-height: 20vh` and the grid gives its row what is left. The player cannot read what is asked | `390x844-05-decision-main-action` |
| F4 | **The hand is cut.** The hand region is 7 to 59 px wide beside the counters, so the fan collapses to one visible card, and at 360, 375 and 844x390 half of it is below the screen. The footer's wordmark and links lie over the hand and the counters | `360x640-08-table-mid`, `844x390-08-table-mid` |
| F5 | **A touch cannot open a card to read it.** A tap does nothing. A press held for 500 ms opens the zoom view, and lifting the finger closes it. The finger is on the card the whole time | `390x844-09-zoom-after-tap`, `390x844-10-zoom-long-press-held`, `390x844-11-zoom-after-release` |
| F6 | **The zoom view does not fit a phone.** It sizes the image by height only: at 390x844 the image is 389 px wide in a 358 px view, so the right edge of the card is cut. The name and rules text are pushed off the screen | `390x844-10-zoom-long-press-held` |
| F7 | **A zoom view opened from the log traps a touch player.** It is modal, its Close button is at x 446, y 1590 on a 390x844 screen, and the only other way out is Escape. The same holds for a Station's other side | `390x844-13-zoom-from-log` |
| F8 | **The zoom view depends on where its card is.** `ZoomCard` renders the view inside its own pane. `position: fixed` escapes a scrolling pane, but not a stacking context: Help and Leave game are drawn over the zoom view, and the hand slot that raises a card makes a context of its own. Three places in the code already work around this (`Hand.module.css`, `BaseView.tsx`, `motion.ts`) | `390x844-10-zoom-long-press-held`, `844x390-10-zoom-long-press-held` |
| F9 | **Most cards on the table have no zoom at all.** The cards of a Base, an opponent's Base, a seen hand and the revealed Influences are drawn with `Card`, not `ZoomCard`. On a desktop they are large enough to read. On a phone they are not, and the log is the only way to a card's text | Code: `BaseView.tsx`, `Log.tsx` (`SeenHand`), `Result.tsx` |
| F10 | **Hover and keyboard carry behaviour a phone lacks.** The hand raises a card on `:hover`, which sticks after a tap. Help opens on `?`. Escape is the only close of the zoom view. The Base zooms by wheel and by + and -; there is no pinch | Code: `Hand.module.css`, `Help.tsx`, `Zoom.tsx`, `BaseView.tsx` |
| F11 | **Tap targets are under 44 px.** At 390x844 mid-game 44 of 53 controls are smaller: log card links 20 px high, Help and Leave game 36 px, View Base 40 px, the piles 31x62 px, Close 56x26 px, the lobby checkboxes 13x13 px, the footer links 24 px high. On the plain table all 41 controls are smaller | Measurement files, `small` |
| F12 | **Full-height rules use `vh`.** The table is `height: 100vh`. On a phone that is the height with the browser bars hidden, so the bottom of the table lies under the bars. No rule uses a safe-area inset, and the viewport tag lacks `viewport-fit=cover` | Code: `global.css`, `Zoom.module.css`, `index.html` |
| F13 | **The tablet is close.** At 768x1024 the stacked table works with three or four seats: Base scale 0.76, a readable log. With six seats the opponents take 610 px and the Base is below the screen. Tap targets are as small as on a phone | `768x1024-08-table-mid`, `768x1024-21-table-six-seats` |
| F14 | **The screens outside the table mostly fit.** Name, lobby, waiting and the result have no sideways scroll at any viewport. The lobby and the result scroll down, as designed. The Help dialog fits. Their faults are tap targets (F11) and `vh` (F12) | `360x640-02-lobby-full`, `390x844-15-help`, `390x844-19-result` |

What works and stays: no screen scrolls sideways; the name, lobby and waiting
forms; the Help dialog's narrow arrangement; the choice dialogs, which fit a
phone already (`390x844-04-table-start`); the plain table as a long page.

## Methods

What the research gave, and what this plan takes from it.

| Method | Use here |
| --- | --- |
| One pane at a time with a bottom tab bar | The phone table. A card table has more regions than a phone has room: the regions a player acts in stay, the others take turns |
| `dvh` and `svh` units | Every full-height rule. `100dvh` follows the browser bars; `vh` stays first as the fallback |
| Safe-area insets | `viewport-fit=cover` and `max(<padding>, env(safe-area-inset-*))` on the edges that hold controls: the tab bar, the hand, the sheets |
| `pointer` and `hover` media features | Styles only: `@media (hover: hover)` around every hover effect, `@media (pointer: coarse)` for the 44 px minimum. Input type is read from the feature, never guessed from the width |
| `pointerType` of the event | Behaviour: a touch examines, a mouse click acts. A laptop with a touch screen gets both right |
| Tap to inspect, not long press | A long press cannot be discovered, collides with the system's own long-press menu, and hides the card under the finger. The long press stays as a second way |
| A portal for overlays | One zoom host renders into `document.body`. No pane's overflow, transform or stacking context can reach it |
| The `<dialog>` element and its top layer | Considered and not taken: the dialogs here share tested focus rules (`modal-focus.ts`), the hover zoom must not be modal or take the pointer, and the unit tests run in jsdom |
| Container queries | Not for the table grid: its arrangement follows the window. Considered for `Counters`, which is drawn in slots of different width; M6 decides with the code in hand |
| `touch-action` | `manipulation` on the table, so a double tap does not zoom the page. `none` stays on the Base, which handles its own drag and pinch. The page's own pinch zoom is never turned off (`user-scalable=no` is an accessibility fault) |
| `overscroll-behavior` | `none` on the table, so a drag on the Base does not pull the page down to reload it |
| Device emulation in the browser tests | The matrix below, on the pinned Chromium: viewport, device scale, `isMobile`, `hasTouch`, real taps |
| Visual regression | Geometry, not pixels: each test measures boxes, as `e2e/table-layout.spec.ts` does. Screenshots are saved as artifacts for a person to look at. Pixel baselines are not committed: they differ between a developer's machine and CI |

## Decisions

Row M1 records 1, 2 and 3 in `docs/decisions/`. The operator can overturn any
of them.

### 1. Viewport classes

One module, `src/client/viewport.ts`, names the class of the window. The table
carries it as `data-viewport`, and the table's CSS keys on that attribute, so
the limits are written once and a unit test can set them.

| Class | Window | Table |
| --- | --- | --- |
| `wide` | At least 1,024 px wide and more than 500 px high | Three columns. Unchanged |
| `medium` | 640 to 1,023 px wide and at least 900 px high (over 500 px before M14) | The stacked table of today, repaired in M11 |
| `compact` | Under 640 px wide | The phone table: one pane at a time |
| `short` | 500 px high or less, any width under 1,024; since M14 also 640 to 1,023 px wide and under 900 px high | The phone table on its side |

A window 500 px high or less and at least 1,024 px wide is `wide`: no phone
is that wide, and the desktop tests at 1024x720 and above do not change.

### 2. The phone table

The table is as tall as the window and the page never scrolls, as on a
desktop. Top to bottom in `compact`:

```
+--------------------------------------+
| Players strip: one chip per player,  |  name, Credits, colonists,
| you first. Scrolls sideways          |  achievements, hand size
+--------------------------------------+
|                                      |
|  The pane in view: Base, Supply,     |  takes the height that is left
|  Players or Log                      |
|                                      |
+--------------------------------------+
| What is asked of you, its buttons    |  scrolls inside past 30% of the height
+--------------------------------------+
| Your hand, as a fan                  |  cards 72 px wide
+--------------------------------------+
| Base | Supply | Players | Log | Menu |  tab bar, 48 px, above the safe area
+--------------------------------------+
```

- **Always on screen:** every player's progress (the strip), the decision,
  your hand, the tab bar. Those are what a player watches and acts on.
- **Panes:** Base (yours, or the opponent's in focus), Supply with the Deck
  and the Discard pile, Players (the full counters, the Base previews, the
  target buttons), Log with the Influences of the game.
- **The game moves the pane.** When a decision of yours points at a pane, that
  pane comes into view: Supply for a Draft, the Base for a place, Players for
  a target. A tab whose pane holds an option carries a mark. A press on a tab
  always wins over the game's choice until the next decision.
- **Menu** holds Help, Leave game (or Show result and Back to lobby), the two
  report links, the version and the Plepic wordmark. The footer band is not
  drawn on the phone table: it has no room there.
- **One document.** The same elements in the same order as today; CSS shows
  the pane in view and hides the others. Tab order, roles and names do not
  change, so the desktop tests and the keyboard keep working. The tab bar is a
  real `tablist`.
- **`short`** has two columns: the pane on the left, the decision and the hand
  on the right, the tab bar as a rail on the left edge, the strip on top.

### 3. Examining a card by touch

| Input | A card that answers no decision | A card that answers a decision |
| --- | --- | --- |
| Touch: tap | Opens the zoom view | Opens the zoom view, which holds one button with the engine's label, such as "Draft Rover". The button sends the option and closes the view |
| Touch: hold 500 ms | Opens the same view. Lifting the finger leaves it open | The same |
| Mouse: hover 500 ms | As today: a view that follows the hover | As today |
| Mouse: click | As today: nothing | As today: sends the option at once |
| Keyboard | As today: space opens, Escape closes | As today: Enter sends, space opens |

- The view opened by a touch is modal. It closes on its Close button (at least
  44 px, at the bottom, inside the safe area), on a tap outside the card, and
  on Escape. Focus returns to the card.
- A touch never sends an option straight from a card. Cards on a phone are
  small and lie close together; the player reads the card, then presses a
  named button. That costs one more tap for each pick. See open question 1.
- The rule holds for every card: hand, Supply, the piles, the Discard dialog,
  a Base, an opponent's Base, a seen hand, the revealed Influences, the log.
- The input is read from the event's `pointerType`, not from the window.

### 4. One zoom host

`ZoomHost` is mounted once, above the table and its dialogs. `ZoomCard`, the
log, the Station's other side and the Base ask it to show a card; it renders
the one view through a portal into `document.body`.

- The view is no longer a child of any pane. Overflow, `transform`,
  `z-index` and stacking contexts of a pane cannot clip it, scale it or cover
  it. This is "zoom works regardless of panes".
- Layers are tokens in `tokens.css`, lowest first: table, table controls (Help,
  Leave), dialogs, zoom, notices. No component writes a bare `z-index`.
- The view fits the window by both sides: the image is as large as the
  smaller of the width and the height allows, the whole card always on
  screen. In `compact` the image is on top and the text and the buttons
  below; in `short` and wider they lie side by side. A tap on the image
  switches between the whole card and the card at full width, scrolling.
- The Base keeps its own pan and zoom and gains a two-finger pinch. Its
  controls are 44 px. A press that moves less than 8 px is a tap on the card
  under it; more is a drag of the Base.

### 5. Tests

- The browser tests keep one Playwright project and one worker. The mobile
  specs open their own contexts with a viewport, a device scale, `isMobile`
  and `hasTouch`, from one list in `e2e/mobile/devices.ts`.
- Layout is tested on a scripted table, as `e2e/table-layout.spec.ts` does:
  the spec answers the socket with a view from `view-fixture.ts`. A matrix of
  seven viewports costs milliseconds each. One flow per row plays against the
  real server by taps.
- M1 writes the measurements of the audit as tests. A measurement that fails
  today is a `test.fail` that names the row that fixes it. Each row removes
  its marks. M13 holds that none is left.
- [`architecture.md`](../../current/architecture.md#tests) gives the browser
  tests a budget of 60 s. M1 measures the suite and states the new budget.
- Chromium's emulation is not a phone. Safari's own behaviour (the bars and
  `dvh`, the long-press menu, the safe area) is checked on real phones against
  the test environment before the stack merges; see Verification.

### 6. What does not change

- The engine, the protocol and the server. No message changes.
- The `wide` table: layout, hover zoom, mouse clicks, keyboard. Three
  additions reach it, each because the fault is on the desktop too: the zoom
  view is drawn above Help and Leave game (F8); a click on a card of a Base
  without a drag opens its zoom view (F9); hover effects apply only where the
  device can hover.
- The plain table stays a debugging aid. It gets 44 px buttons and no more.

## Skills and tools

| Need | Have | Verdict |
| --- | --- | --- |
| Design and adaptation guidance | The `impeccable` skill, version 4.13.2, at user level | Use it. `adapt` for M5 to M11, `audit` in M13 for the technical check, `harden` for long names, six seats and a 12-card hand, `polish` once before M13. Read its `reference/craft-floor.md` before each UI edit. The repository has no `PRODUCT.md` or `DESIGN.md`: the Interface section of `architecture.md` is the brief, and this is a refinement that keeps the incumbent look. Do not run `init` or `document` in these rows |
| Device emulation | `@playwright/test` 1.66.0 with its Chromium, installed | Enough for the gate. Do not upgrade it |
| Visual regression | Playwright's geometry and screenshots | Enough. No new tool; see Methods |
| Library documentation | Context7 | Use it for React portals and Playwright's touch and emulation API before writing against them |
| Test-first work | The `superpowers` skills `test-driven-development` and `verification-before-completion` | Use them |
| Safari's engine | Playwright's WebKit is not installed | Missing, optional. `npx playwright install webkit` gives the WebKit of the pinned version. It is a local check only: the gate and CI stay on Chromium. Not installed by this plan; open question 5 |
| A real phone | The `deploy-test` label puts a pull request's head on the test environment | Use it on the top of the stack before the merge |

Nothing that the rows need is missing.

## Rows

One row is one pull request in this repository. The rows are a stack: each
branches from the one before it, and M1 from `main`. Branch names are
`mobile/m1-harness` and so on. Every row runs `bash scripts/validate` and
`npm run check` before handoff, and updates `docs/current/architecture.md` in
the commit that changes the behaviour. Sizes are estimates of changed lines,
tests included.

| Row | Title | Size | Depends on | Deploys |
| --- | --- | --- | --- | --- |
| M0 | This plan | 550 | none | no |
| M1 | Decision record and the mobile test harness | 550 | M0 | no |
| M2 | Foundations: viewport class, units, safe area, layers, hover | 450 | M1 | yes |
| M3 | One zoom host, above every pane, that fits every window | 650 | M2 | yes |
| M4 | Examine a card by touch | 600 | M3 | yes |
| M5 | Every card on the table opens; pinch on the Base | 650 | M4 | yes |
| M6 | The phone table: panes and the tab bar | 750 | M5 | yes |
| M7 | The phone table: players strip and Players pane | 600 | M6 | yes |
| M8 | The phone table: decisions, Build and the hand | 700 | M7 | yes |
| M9 | The phone table: Menu | 500 | M8 | yes |
| M10 | Dialogs and the screens outside the table | 600 | M9 | yes |
| M11 | The phone on its side, and the tablet | 650 | M10 | yes |
| M12 | A whole game by touch | 450 | M11 | no |
| M13 | Close: matrix, audit, documents | 350 | M12 | yes |
| M14 | Low windows: a small tablet or phone on its side | 400 | M13 | yes |
| M15 | Final review fixes: the zoom and interaction | 600 | M14 | yes |
| M16 | Final review fixes: layout and documents | 600 | M15 | yes |
| M17 | Second review fixes: touch and the zoom | 600 | M16 | yes |
| M18 | Second review fixes: crowded tables and documents | 400 | M17 | yes |
| M19 | Third review fixes: an action that appears under the finger | 450 | M18 | yes |

### Rows in detail

- [x] **M0 This plan.** Files: `docs/working/mobile/plan.md`. Verify: the
      link check and the format check of `bash scripts/validate` pass.

- [x] **M1 Decision record and the mobile test harness.** No client code
      changes. Files: `docs/decisions/0012-play-on-a-phone-one-pane-at-a-time.md`
      (decisions 1 to 3 above), `e2e/mobile/devices.ts` (the seven viewports
      with their context options), `e2e/mobile/table.ts` (the scripted table,
      a tap, a held touch, and the measurements: regions inside the window,
      no two regions overlapping, controls under 44 px), `e2e/mobile-audit.spec.ts`,
      `docs/current/architecture.md` (Tests: the matrix and the budget),
      `docs/current/overview.md` (the link to this plan).
      Accept: the spec states F1 to F7 and F11 as measurements at each
      viewport; those that fail today are `test.fail` with the row that fixes
      them; the desktop column passes unmarked. The suite's time is measured
      and the budget written down.
      Tests: `npm run check`.

- [x] **M2 Foundations.** Files: `src/client/index.html` (`viewport-fit=cover`),
      `src/client/styles/tokens.css` (layer tokens, `--tap-min`, safe-area
      tokens), `src/client/styles/tokens.test.ts`, `src/client/styles/global.css`
      (`dvh` after `vh`, safe-area padding, hover rules inside
      `@media (hover: hover)`, `touch-action`, `overscroll-behavior`,
      `text-size-adjust`), `src/client/viewport.ts` and `viewport.test.ts`
      (`viewportClass`, `useViewportClass`), `src/client/table/Hand.module.css`
      (the rise on hover only where the device hovers; it stays on focus),
      `e2e/mobile-audit.spec.ts`, `docs/current/architecture.md`.
      Accept: the table's height equals the visible height at every viewport
      (F12); after a tap no card stays raised (F10); `viewportClass` returns
      the class of decision 1 at each limit and one pixel either side;
      every existing browser test passes unchanged.
      Tests: unit tests for `viewport.ts` and the tokens; the audit spec.

- [x] **M3 One zoom host.** Decision 4, with today's ways of opening.
      Files: `src/client/cards/ZoomHost.tsx` (context, portal, the one view),
      `ZoomHost.test.tsx`, `src/client/cards/Zoom.tsx` (`ZoomCard` asks the
      host), `Zoom.module.css` (fit by both sides, the `compact` arrangement,
      Close at 44 px), `src/client/table/Table.tsx` (mounts the host),
      `src/client/table/Log.tsx` (`ZoomDialog` asks the host),
      `src/client/styles/tokens.css` (the layers in use), `e2e/zoom.spec.ts`,
      `e2e/mobile-zoom.spec.ts`, `docs/current/architecture.md`.
      Accept: the zoom view is a child of `body`; at each of the seven
      viewports the whole card image and the Close button lie inside the
      window (F6, F7); the view is above Help and Leave game (F8); a card
      inside an element with `transform`, `overflow: hidden` and its own
      `z-index` opens the same view at the same place; hover, space bar,
      Escape and the return of focus pass their existing tests.
      Tests: unit tests for the host (one view at a time, focus, Escape,
      order with other dialogs); `e2e/mobile-zoom.spec.ts` on the zoom
      harness at seven viewports.

- [x] **M4 Examine a card by touch.** Decision 3. Files:
      `src/client/cards/Zoom.tsx` (the pointer rules by `pointerType`),
      `ZoomHost.tsx` (the action button, close on a tap outside),
      `Zoom.module.css`, `src/client/cards/Zoom.test.tsx`,
      `src/client/table/Interactions.test.ts`, `e2e/mobile-zoom.spec.ts`,
      `docs/current/architecture.md`.
      Accept: a tap on a hand card opens the view and a tap on Close or
      outside closes it (F5); the view stays open after a held touch is
      lifted; a tap on a card that answers a decision sends nothing, and the
      button in the view sends that option once and closes the view; a mouse
      click on the same card still sends at once; a touch that scrolls a pane
      opens nothing.
      Tests: unit tests for each cell of decision 3's table; the browser spec
      with real taps on a scripted table at 390x844 and 768x1024.

- [x] **M5 Every card on the table opens; pinch on the Base.** Files:
      `src/client/table/BaseView.tsx` (a tap or a click without a drag opens
      the card; a target option goes through the view on touch; pinch;
      controls at 44 px), `BaseView.module.css`, `BaseView.test.ts`,
      `src/client/table/gestures.ts` and `gestures.test.ts` (tap or drag,
      pinch distance: pure functions), `src/client/table/Log.tsx` (the seen
      hand), `src/client/screens/Result.tsx` (revealed Influences),
      `e2e/mobile-zoom.spec.ts`, `docs/current/architecture.md`.
      Accept: a tap opens a Module of your Base, the Station, a Module of an
      opponent's Base, a card of a seen hand and a revealed Influence (F9); a
      drag of 8 px or more pans and opens nothing; a pinch changes the Base's
      scale and Fit restores it; a Steal Module option is sent from the view
      on touch and from the card with a mouse.
      Tests: unit tests for `gestures.ts` and `BaseView`; the browser spec
      with a two-finger pinch.

- [x] **M6 The phone table: panes and the tab bar.** Decision 2, the frame.
      Files: `src/client/table/Panes.tsx` (the `tablist`), `Panes.module.css`,
      `src/client/table/panes.ts` and `panes.test.ts` (the pane a decision
      points at, and which tabs carry a mark: pure), `PictureTable.tsx`
      (`data-viewport`, `data-pane`, the tabs), `PictureTable.module.css` (the
      `compact` grid), `src/client/styles/global.css` (no footer band on the
      phone table), `e2e/mobile-table.spec.ts`, `docs/current/architecture.md`.
      Accept, at 360x640, 375x667, 390x844 and 412x915 with two, four and six
      seats: the pane, the decision, the hand and the tab bar lie inside the
      window and no two overlap (F1, F4); the page does not scroll; the Base
      pane is at least 300x200 px and a Station with four Modules is drawn at
      a scale of 0.3 or more; each tab shows its pane; a Draft brings Supply
      into view and a Build brings the Base; every test at 1000x720 and wider
      passes unchanged.
      Tests: unit tests for `panes.ts`; the browser spec on scripted tables.
      Note: a hidden pane has no boxes. `motion.ts` already moves a card that
      has no box at one end as a ghost from its seat's panel; the row checks
      a Draft and a Build with the Supply pane hidden.

- [x] **M7 The phone table: players strip and Players pane.** Files:
      `src/client/table/Counters.tsx` (the chip), `Counters.module.css`,
      `PictureTable.tsx`, `PictureTable.module.css`, `src/client/table/Table.test.ts`,
      `e2e/mobile-table.spec.ts`, `docs/current/architecture.md`.
      Accept: with six seats at 360x640 the strip is one row of at most 64 px
      and shows each player's Credits, colonists, achievements and hand size
      against the targets; a chip opens that player in the Players pane;
      View Base shows that Base in the Base pane and Your Base returns; the
      target, Flip and Exchange buttons are at least 44 px and send their
      options (F11); an opponent's Influences stay hidden, as R2.3 asks.
      Tests: component tests for the chip; the browser spec with six seats
      and a target decision.

- [x] **M8 The phone table: decisions, Build and the hand.** Files:
      `src/client/table/Hand.tsx` (card width from the viewport class),
      `Hand.test.ts`, `PictureTable.tsx`, `PictureTable.module.css` (the bar:
      its own height up to 30% of the window, buttons at 44 px),
      `src/client/table/BaseView.tsx` (an offered place is never drawn under
      44 px: the fit stops there and the Base pans), `BaseView.test.ts`,
      `src/client/table/build/Build.tsx` (if the bar's steps need it),
      `e2e/mobile-build.spec.ts`, `docs/current/architecture.md`.
      Accept: the bar shows its lead and at least one row of buttons at
      every phone viewport (F3); every button in it is at least 44 px high; a
      12-card hand lies inside the window; Build by taps works at 360x640:
      Module, place, turn, Confirm, with each place at least 44 px (F2); the
      Base does not jump between the steps.
      Tests: unit tests for the fan and the fit; `e2e/mobile-build.spec.ts`
      plays the Build of `e2e/build.spec.ts` by taps at 360x640 and 390x844.

- [x] **M9 The phone table: Menu.** Files: `src/client/table/Menu.tsx` and
      `Menu.module.css`, `src/client/table/Table.tsx`, `Table.module.css`,
      `src/client/table/Help.tsx`, `Leave.tsx`, `Panes.tsx`,
      `e2e/mobile-table.spec.ts`, `docs/current/architecture.md`.
      Accept: in `compact` and `short` Help, Leave game, the two report links,
      the version and the wordmark are in Menu and cover no region; after the
      result, Show result and Back to lobby are there; Help opens from Menu
      and closes by its button; Leave game still asks first and sends
      `game.leave` once; from `medium` up the footer band and the buttons are
      where they are today.
      Tests: component tests for Menu; the browser spec; `e2e/report.spec.ts`
      still finds both links.

- [x] **M10 Dialogs and the screens outside the table.** Files:
      `src/client/table/Decisions.module.css`, `Help.module.css`,
      `Leave.module.css`, `Log.module.css`, `PictureTable.module.css` (the
      Discard dialog), `src/client/screens/Result.module.css`,
      `Lobby.module.css`, `src/client/ReportLink.module.css`,
      `e2e/mobile-screens.spec.ts`, `docs/current/architecture.md`.
      Accept, at every viewport: each dialog (choice, defence, seen hand,
      Discard pile, Help, leave, result) lies inside the visible window, its
      content scrolls inside it and its buttons stay on screen; every control
      on name, lobby, waiting, result and the plain table is at least 44 px
      in one direction and 24 px in the other, with 44x44 for a button (F11);
      no input makes Safari zoom on focus (text at 16 px or more).
      Tests: the browser spec measures every screen of the matrix.

- [x] **M11 The phone on its side, and the tablet.** Files:
      `PictureTable.module.css` (`short`: two columns; `medium`: the
      opponents row with five and six seats), `Panes.module.css` (the rail),
      `Counters.module.css`, `src/client/table/Hand.tsx`, `Hand.test.ts`,
      `Zoom.module.css` (side by side in `short`), `e2e/mobile-table.spec.ts`,
      `docs/current/architecture.md`.
      Accept: at 844x390 the pane, the decision and the hand lie inside the
      window with two to six seats, and the left and right safe areas hold no
      control; turning the phone keeps the pane in view and an open zoom view;
      at 768x1024 with six seats the Base is on screen (F13); at 768x1024 and
      at 1024x768 with a coarse pointer every control is at least 44 px.
      Tests: the browser spec at 844x390, 768x1024 and 1024x768, and one that
      changes the viewport while a zoom view is open.

- [x] **M12 A whole game by touch.** Tests only. Files:
      `e2e/mobile-game.spec.ts`, `e2e/mobile/table.ts`.
      Accept: at 390x844 with touch, against the real server and seeded
      non-human players, the test enters a name, creates a game, Drafts from
      Supply, Builds by Module, place and Confirm, opens and closes a card in
      each pane, and plays to the result, using taps only: no `click()` from
      script, no key, no mouse. The same test at 844x390 plays to the first
      Build. Screenshots of every step are saved as artifacts.
      Tests: `npm run check`, inside the budget M1 set.

- [ ] **M13 Close.** Files: `e2e/mobile-audit.spec.ts` (no `test.fail` left;
      the whole matrix below), `docs/current/architecture.md` (the sentence
      "No phone layout" and the paragraph around it state the four classes),
      `docs/current/overview.md`, `README.md` if it names the supported
      windows, this plan (status), and whatever the `impeccable audit` and
      `polish` passes find, when that is small. A finding that is not small
      becomes a new row here before it is worked on.
      Accept: every cell of the matrix passes; the operator has played on
      real phones against the test environment.
      State: the first holds. The second is open, and this row is ticked when
      it is done.

- [x] **M14 Low windows.** Found by the audit of M13. At 960x600, a small
      tablet on its side or a low desktop window, the table is `medium` and
      the Base is below the fold of its scrolling column at four and at six
      seats; nothing on screen says so. At 667x375 the last button of a Main
      Action is cut by about 5 px, and at 568x320 the second by half; the bar
      scrolls there. Files: `src/client/viewport.ts` (whether a window 501 to
      800 px high is `short`), `PictureTable.module.css`, their tests,
      `e2e/mobile/devices.ts`, decision 0012 if a limit changes.
      Accept: at 960x600 with four and six seats, with a mouse and with a
      finger, the Base is on screen; at 667x375 the three buttons of a
      Station are whole.
      Done: `short` now takes every window from 640 to 1,023 px wide under
      900 px high, not only to 800 px: at 1000x801 with six seats the stacked
      table still drew no Base, and at 640x801 its regions overlapped. At
      667x375, 568x320 and 960x600 the lead and the three buttons of a Station
      are whole and the Station is in view. The three are in the matrix of
      every mobile spec. Left as it is: a hand of 12 leaves about 17 px of each
      card at 667x375 and 568x320.

- [x] **M15 Final review fixes: the zoom and interaction.** The review of the
      whole stack found faults in what M3 to M6 and M12 built. Files:
      `src/client/cards/` (the zoom view and the focus rules), `Decisions.tsx`,
      `Panes.tsx`, `PictureTable.tsx`, `Log.tsx`, `useGestures.ts`,
      `Hand.module.css`, their tests, `e2e/zoom-modal.spec.ts`, `e2e/mobile-zoom.spec.ts`,
      `e2e/shutdown.spec.ts`, `e2e/mobile-game.spec.ts`.
      Accept: no press goes through a view that the space bar opened, and no
      mouse changes or closes it but by a press outside; a locked screen has no
      zoom view, and Start again has the focus; a touch that a short drop
      interrupts opens none afterwards; the card of a choice, a defence
      and a "now or later" opens by a tap and sends nothing; a card at full
      width is whole again when the window becomes `wide`; a view whose card
      went out of view gives the focus to the decision; each tab has its
      `tabpanel`, that of Log with the Influences; a card of the hand does not
      glide up under reduced motion; the game by taps presses Build by its name.
      Done: each has a test that failed first. `keyboard.spec.ts` changed, for
      the card of a choice is one more stop of the Tab key. It,
      `table-layout.spec.ts` and `build.spec.ts` find the board by `data-board`,
      for the Base has one more element around it.

- [x] **M16 Final review fixes: layout and documents.** The second part of the
      same review. Files: `PictureTable.module.css`, `BaseView.module.css`,
      `Log.module.css`, `Lobby.module.css`, `Waiting.module.css`,
      `Result.module.css`, `tokens.css`, `e2e/mobile-influences.spec.ts`,
      `e2e/mobile/engine-game.ts`, `e2e/mobile/table.ts`, `e2e/mobile-screens.spec.ts`,
      `modal-focus.ts`, `e2e/shutdown.spec.ts`, `docs/current/architecture.md`,
      this plan (Release).
      Accept: in a six-seat game of the engine with one, three and six effects
      printed in Supply, a Build is played by taps to Confirm at 768x1024 and
      1024x768, and at each step the lead, the buttons of the bar and those over
      the Base are whole and answer; a name of 20 letters with no break makes
      nothing scroll sideways at any viewport; at 568x320 with six seats and the
      Log open each chip is whole; at 360x640 with 47 px and 34 px of safe area
      every button of a Build is whole; with a choice open when the server
      restarts in a `wide` window, the Tab key goes from Start again to the links
      of the footer.
      Done: each has a test that failed first. The helper that measured sideways
      scroll compared the page with `innerWidth`, which a phone widens with the
      page, and so passed whatever it measured. Left as it is: with a mouse in a
      `wide` window the centre column still scrolls as a whole when the printed
      effects leave the Base no room, at 1280x800 from five of them on.

- [x] **M17 Second review fixes: touch and the zoom.** The first part of the
      second review of the whole stack. Files: `src/client/cards/touch.ts` (new),
      `Zoom.tsx`, `ZoomHost.tsx`, `Zoom.module.css`, `modal-focus.ts`,
      `BaseView.tsx`, `useGestures.ts`, `PictureTable.tsx` and its CSS, `Help.tsx`,
      `Table.tsx`, `Decisions.tsx`, their tests, `e2e/mobile-touch.spec.ts` (new),
      `e2e/mobile/engine-game.ts`, `e2e/mobile-zoom.spec.ts`,
      `e2e/zoom-modal.spec.ts`, `docs/current/architecture.md`, this plan.
      Accept: at 390x844, 568x320 and 768x1024, when a card of Supply goes between
      the start and the end of a touch, the card in its place sends nothing and
      does not open; the same holds for the hand, a Module, a pile and a choice; a
      card that answers grows at full width beside the longest label, with an image
      and buttons of at least 44 px, and is whole again after; the keys of Help do
      nothing behind an open card and on a locked screen, and the focus returns
      through dialogs that overlapped; a finger finds no card in the decision bar
      that a tap does not open.
      Done: each has a test that failed first. With a finger the decision bar has
      no picture of the card of a Main Action, on a tablet as on a phone: the
      buttons name the card, and it opens on the Base.

- [x] **M18 Second review fixes: crowded tables and documents.** The second part of
      the same review. Files: `PictureTable.tsx` and its CSS, `Result.tsx` and its CSS,
      `cut-edge.module.css` (new), `global.css`, `e2e/mobile/devices.ts`, `e2e/mobile/engine-game.ts`,
      `e2e/mobile/table.ts`, `e2e/mobile-influences.spec.ts`,
      `e2e/mobile-screens.spec.ts`, `e2e/mobile-audit.spec.ts`,
      `e2e/mobile-zoom.spec.ts` (a comment), `docs/current/architecture.md`, decision
      0012 (the number of viewports), this plan.
      Accept: in a six-seat game of the engine where all six can be chosen, a Double
      Agent and a Flip leave the decision and every card of the hand in reach at
      768x1024, 640x900 and 1024x768, and each button on a player can be pressed;
      640x900 is a viewport of every spec that takes them all; the plain table does not scroll
      sideways with a name of 20 letters; a victory that five such names share leaves
      the scores at least 120 px and both buttons whole at every viewport.
      Done: each has a test that failed first, but 1024x768, which held already. Left
      as it is: at 640x900 the six players are two rows that scroll, so all but the
      first few buttons are a drag away. The browser step took 408 s of its 395 s: the
      budget is now 510 s.

- [x] **M19 Third review fixes: an action that appears under the finger.** Files:
      `ZoomHost.tsx`, `Zoom.module.css`, `Table.tsx`, `build/Build.tsx`,
      `PictureTable.tsx` and its CSS, their tests, `e2e/mobile/engine-game.ts`,
      `e2e/mobile-touch.spec.ts`, `e2e/mobile-zoom.spec.ts`,
      `e2e/mobile-influences.spec.ts`, `e2e/shutdown.spec.ts`, `e2e/build.spec.ts`,
      `e2e/mobile-table.spec.ts`, `docs/current/architecture.md`, this plan.
      Accept: at 390x844, 568x320, 768x1024 and 1024x768, when an update of the
      engine makes the open card answer, a tap at Close that begins before or after
      the update closes the view and sends nothing, and a later press on the button
      sends once; Close has the same box with and without the button at every
      viewport, at full width too, with the shortest and the longest label; a name of
      20 letters stays in its panel when a Double Agent can name you, at the tablets
      and at 1280x800; after a restart R and Escape leave the preview of a Build as it
      is; no spec reads the socket in the same moment as the press that sends.
      Done: each has a test that failed first, but the last, a race that did not come
      up here. Close now stands before the action, and outside `wide` at the lower
      edge of the view.

## Verification matrix

Every cell is a measurement in `e2e/mobile-audit.spec.ts` or in the spec of the
row it names (`e2e/mobile-*.spec.ts`): the screen's
regions and controls lie inside the visible window, no two regions overlap,
nothing scrolls sideways, and every control meets the 44 px rule. A table
cell also holds: the decision can be read, a card of each pane opens and
closes by a tap, and a Build can be confirmed. "Game" marks the viewports
where M12 plays against the real server.

| Screen | 360x640 | 375x667 | 390x844 | 412x915 | 844x390 | 768x1024 | 1280x800 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Class | compact | compact | compact | compact | short | medium | wide |
| Name | M10 | M10 | M10 | M10 | M10 | M10 | holds |
| Lobby, with an open game | M10 | M10 | M10 | M10 | M10 | M10 | holds |
| Waiting | M10 | M10 | M10 | M10 | M10 | M10 | holds |
| Table, two and four seats | M6 | M6 | M6 | M6 | M11 | M11 | holds |
| Table, six seats | M7 | M7 | M7 | M7 | M11 | M11 | holds |
| Decision bar, each kind | M8 | M8 | M8 | M8 | M11 | M11 | holds |
| Build: Module, place, turn, Confirm | M8 | M8 | M8 | M8 | M11 | M11 | holds |
| Choice and defence dialogs | M10 | M10 | M10 | M10 | M10 | M10 | holds |
| Zoom from hand, Supply, piles, Discard | M4 | M4 | M4 | M4 | M4 | M4 | M3 |
| Zoom from a Base and an opponent's Base | M5 | M5 | M5 | M5 | M5 | M5 | M5 |
| Zoom from the log and a seen hand | M3, M5 | M3, M5 | M3, M5 | M3, M5 | M3, M5 | M3, M5 | M3 |
| Base: pan, pinch, Fit | M5 | M5 | M5 | M5 | M5 | M5 | holds |
| Log, 200 events | M6 | M6 | M6 | M6 | M11 | M11 | holds |
| Help, Leave game, report links | M9 | M9 | M9 | M9 | M9 | M10 | holds |
| Result and the final table | M10 | M10 | M10 | M10 | M10 | M10 | holds |
| Plain table | M10 | M10 | M10 | M10 | M10 | M10 | holds |
| Game | | | M12 | | M12 | | existing |

Since M14 the specs also run every row but the last at 667x375, 568x320 and
960x600, all `short`. Since M18 the specs that take every viewport of
`e2e/mobile/devices.ts` also run at 640x900, the smallest `medium` window.

"holds" is a test that passes today and must pass after every row. The
desktop specs (`table-layout`, `keyboard`, `build`, `motion`, `zoom`,
`skeleton`) run unchanged in every row; a row that has to edit one of them
says why in its pull request.

By hand, before the stack merges: the `deploy-test` label on the top pull
request, then one game each on an iPhone in Safari and an Android phone in
Chrome, upright and on its side, with the checks Chromium cannot make: the
browser bars showing and hiding, the notch and the home bar, the long-press
menu, a double tap, pull to reload, the keyboard over the name field.

## Release

- Rows M2 to M11 and M13 to M19 change files under `src/`. A merge of each to `main`
  builds the image, deploys to live and **ends every game in progress**. Each
  of those pull requests says so. M0, M1 and M12 change documents and tests
  only and deploy nothing.
- That is twelve merges for M2 to M11, M13 and M14, and five more for the fixes of
  the three final reviews, M15 to M19: seventeen interruptions. The rows are reviewed one by one as
  a stack and merged from the bottom in one sitting at a quiet hour; the
  promotions queue and do not cancel each other
  (`.github/workflows/release.yml`). See open question 2.
- Until M6 to M9 have all merged, a phone shows a table that is half
  rearranged. Merging the stack in one sitting avoids that state on live.
- The `deploy-test` label on a pull request ends the test games only.
- No row adds a file the image needs, so the `Dockerfile`, `.dockerignore`
  and the `paths` list do not change.
- Roll back by reverting the promotion commit in `hannosirkel/deploys`.

## Open questions

The operator decided questions 1, 2, 4 and 6 on 2026-12-20, each as
assumed below. Questions 3 and 5 stand on their assumptions.

1. **A touch on a card that answers a decision.** Assumed: it opens the card,
   and a named button there sends the choice: two taps for each pick, no
   pick by accident. The other way: a tap sends at once and only a held touch
   opens the card.
2. **When the stack merges.** Assumed: all rows are reviewed first, then
   merged from the bottom in one sitting at an hour the operator picks. The
   other way: each row merges when it is ready, and live games end up to
   seventeen times.
3. **"Zoom works regardless of panes."** Read as both: a card's zoom view
   opens the same from every pane and is never clipped or covered by one
   (decision 4), and the Base can be zoomed by pinch whichever pane it shares
   the screen with.
4. **The footer on the phone table.** Assumed: the wordmark and the report
   links move into Menu, because the band covers the hand. The Material table
   of `architecture.md` asks for the wordmark in the footer of every screen;
   M9 changes that sentence for the phone table.
5. **WebKit for local checks.** Assumed: not installed; Safari is checked on a
   real phone. Installing Playwright's WebKit needs system packages.
6. **The phone on its side.** Assumed: supported (M11). The other way is a
   line that asks the player to turn the phone upright, which is cheaper and
   worse.
