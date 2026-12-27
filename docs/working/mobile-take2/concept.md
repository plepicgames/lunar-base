# The phone table, take 2: concept

**Goal:** a player can see and play a whole game of Lunar Base on a phone held
in one hand. They can see a whole Base, tell whose it is, change to another
player's Base, read their hand, read any card in full, and answer every
decision without sending one by accident.

The [plan](./plan.md) turned this concept into rows, and they are built.
[`architecture.md`](../../current/architecture.md#phone-table) describes the
result.

## Why take 1 failed

Take 1 squeezed the desktop table into tabs: one pane at a time behind a tab
bar. Its tests measured boxes. Nobody judged whether a person could see the
screen. On a real phone the operator could not see the Base, could not change
between Bases, and could not read the deck or the hand.

It was never merged. Its code is in the closed pull request 74 (commit
`7fbed07`). What it found and `main` still has is in the
[findings](../desktop-from-phone/findings.md). Take 2 reuses none of its
layout. It takes three lessons:

| Lesson | Consequence here |
| --- | --- |
| The Base was one tab among five, so it was usually hidden | The Base is the screen. Everything else is a strip around it or a sheet over it |
| A card was a button that sent its option; a card that moved under a finger sent a choice | No card, cell or tab ever sends. Only a labelled button sends |
| Geometry passed and the screen was unusable | Every row is accepted by a reviewer who looks at screenshots against the mockups, and the operator tries a phone twice |

## Measurements

Measured on 2026-12-20 at commit `e7ebc62`. Sizes are CSS pixels. Game numbers
come from 60 games played by the built-in player with 2 to 6 seats (240 Bases
at the end of a game, about 4,600 decisions). A person may hold more cards
than the built-in player does.

A phone's browser takes part of the height. The page gets about 360x650 of a
360x780 phone and 390x664 of a 390x844 phone while the browser's bars show,
and the full height when they hide. Landscape gets about 750x340 of 844x390.
The design must work at the smaller figure.

### Cards

A card is 50x100 mm: one wide, two high. The images are 240x480 and 591x1181.
On a 390 px phone one pixel is about 0.16 mm, and text under 7 px of capital
height cannot be read. The title's capitals are 0.10 of the card's width, an
action's label 0.04, the rules text 0.035.

| Tier | Card width | What a person can read | Fits 360x780 | Fits 390x844 | Fits 844x390 |
| --- | --- | --- | --- | --- | --- |
| Token | under 56 | Colour and type only | n/a | n/a | n/a |
| Identify | 72 to 110 | Title, Orbs, artwork | 4 across, 5 rows | 5 across, 5 rows | 11 across, 2 rows |
| Scan | 150 to 200 | Also the action icons and their labels | 2 across, 2 rows | 2 across, 2 rows | 5 across, 1 row |
| Read | 244 or more, 300 comfortable | All printed text | 1 card, 330 wide | 1 card, 346 wide | None: the height allows 170 |

Two findings follow. One card at reading size fills a portrait phone almost
exactly, because both are about 1:2. And no card can be read in landscape, so
landscape shows the card beside its text as real text.

The picture
[`08-reference-sheet.jpg`](./mockups/08-reference-sheet.jpg) shows the desktop
table in a late game, the same table on a phone today, and one card at each
width.

### Groups

| Element | On the desktop table | Size in a game | On a phone |
| --- | --- | --- | --- |
| Base grid | Cells of 90 px, scaled up to 135 | One cell is one card width. Station and Modules cover two cells each. Median 3 Modules, 9 in 10 at most 6, most 10. Bounding box median 4x4 cells, 9 in 10 at most 6x5, most 7x7 | The stage is about 374 wide and 280 to 430 high. Whole Base: 4x4 gives cells of 86 to 93, 6x5 gives 57 to 62, 7x7 gives 40 to 53 |
| Places offered by a Build | Dashed outlines of 90 px | Base and places together: median 5x5 cells, 9 in 10 at most 7x6, most 11x11 | 7x6 gives outlines of 49 to 53, enough for a finger. Under 44 the stage zooms until an outline is 48, opens on the place nearest the middle, and the player pans (11x11 would give 31) |
| Hand | A fan, cards 64 to 110 wide | Median 2 cards, 9 in 10 at most 4, most 10 | A row of card tops 70 wide with the name under each. 4 fit at 360, 5 at 390; more scroll sideways. Cards never overlap |
| Supply | 44 px cards in a strip | Seats + 3, so 5 to 9 cards; 12 seen | A sheet with 4 columns: cards 80 to 87 wide with names. 8 show without a scroll at 390x844; 4 at 390x664 and 360x640 |
| Deck, Discard | 31 px piles with counts | Discard median 24 cards at the end, most 43 | Counts on the bottom bar. The Discard opens as the same grid |
| Opponents | A rail, 196x138 each, with a Base preview 194x38 | 1 to 5 | A tab each, 52 high. Four seats: 85 to 92 wide with icons. Six seats: 55 to 60 wide, three coloured numbers |
| Counters | Dial, bars, icons | Credits of 20, colonists of 10, achievements of 5 with up to 5 icons, hand size, own Influences of 4 | Three numbers on each tab. In full on the stage's header for the Base in view, and for everyone in the More sheet |
| Decision | A bar, or a dialog over the table | 14 kinds. Most options seen: Flip 64, Build 56, Draft 12, Discard 9, main action 7, target 6. Longest label 123 characters | A strip 58 high that says what is asked. The choice is made in a sheet, on a card in the reader, or on the stage |
| Log | A column 224x431 | One sentence per event, the last 200 | The newest sentence in the strip. A sheet shows about 14 lines |
| Influences in this game | A list of up to 8 names | 8 | Chips in the More sheet; each opens its card |

## The concept: a stage and a dock

The screen has four fixed parts, top to bottom. Nothing in it scrolls up or
down, and it never changes arrangement during a game.

```
+----------------------------------------+
| Ann you | Bea    | Cy     | Dee        |  seat tabs, 52 px: three counters each,
|  2 9 2  | 6 3 3  | 2 5 1  | 3 5 0      |  a dot on the player who decides
+----------------------------------------+
| Your Base              2/20 9/10 2/5   |  the stage: one whole Base, fitted.
|                                        |  Swipe sideways or tap a tab for
|        (the whole Base)                |  another player's. Pinch to zoom.
|                                        |  Tap a card to read it.
+----------------------------------------+
| Your turn: main action     [Choose...] |  the prompt, 58 px: what is asked, or
+----------------------------------------+  who decides and what just happened
| YOUR HAND 5                            |  the hand: card tops with names.
| [card][card][card][card][card]         |  Tap a card to read it.
+----------------------------------------+
|  5 Supply | 15 Discard |  Log  | More  |  the bar, 50 px + the safe area
+----------------------------------------+
```

| Reach | What |
| --- | --- |
| Always on screen | Every player's three counters and who decides; one whole Base and whose it is; what is asked of you, or the newest event; your hand with names; the Supply and Discard counts |
| One gesture | Another player's Base (tap a tab, or swipe the stage). Any card at reading size (tap it). Supply, Discard, Log, More (tap the bar). A closer look at a Base (pinch). The decision's sheet (tap the prompt) |
| Two gestures | Send a choice that names a card (tap the card, press its button). The next card of a group (tap, swipe). A card's text as real text (tap, "Text"). Everyone's full counters and the Influences in the game (More) |
| Three | Leave the game (More, Leave game, confirm) |

### The parts

| Part | Rule |
| --- | --- |
| Seat tabs | You are first. The tab of the Base in view is filled and joins the stage, as a tab does. A dot marks the player who decides. A tap shows that player's Base. It never sends anything. The counters carry their badges with up to four seats and one-digit counts; otherwise they are numbers in the badge's colour. |
| Stage | Shows one Base, fitted whole, never larger than cells of 104. The header names it: "Your Base" in white on blue, "Cy's Base" in orange on purple with an orange frame. Dots under the Base show the place among the players, and on another player's Base a "Your Base" button sits in that row, so it never covers a card |
| Stage gestures | At the fitted size a sideways drag turns to the next player's Base. A pinch zooms up to three times; while zoomed a drag pans and a "Fit" button in the stage's header returns, in the place of the counters. A tap on a card opens the reader. There is no double tap, no long press and no hover |
| Prompt | Your decision: a cyan edge, one line that says what to do, and at most one or two buttons (the options that name no card, such as "Do not Build"). With more, one button opens the decision's sheet. Another player's decision: their name, the kind, and the newest log sentence. A tap opens the Log |
| Hand | The top 92 px of each card at 70 wide: type, Orbs, title, artwork. The name is real text under it. A card that answers the decision glows and carries a "Pick" tag |
| Bar | Supply and Discard with their counts, Log, More |
| Sheet | Rises from the bottom over at most 70% of the height, so the tabs and part of the stage stay in view. It closes by its Close button, a tap outside, or a drag down on its header. Supply, Discard, Log, More, a seen hand and every decision's choices are sheets |
| Reader | One card at reading size on a dark screen: 346 wide at 390x844, 244 at 360x640. It opens on a card of a group (your hand, Supply, the Discard, a Base, a seen hand) and a swipe goes to the next card of that group. A turned card of a Base is shown upright. "Text" shows the name and the printed text as real text. Close is at the top and at the bottom. When the card answers the decision, the button that sends it is at the bottom, with the engine's label |
| Short screens | Under 700 px of height the stage's header is one line and the hand shows 62 px of each card. The Base keeps its room. Under 420 px, as in half a split screen, the hand shows 31 px |

### Mockups

Static HTML with the real card images and one real late game: seat 1 of a
four-seat game with seven Modules and five cards in hand.

| Screen | Picture |
| --- | --- |
| Your Base, your main action, with the browser's bars (390x664) | [`01-your-base-390x664.jpg`](./mockups/01-your-base-390x664.jpg) |
| An opponent's Base | [`02-opponent-base-390x844.jpg`](./mockups/02-opponent-base-390x844.jpg) |
| The reader on a card of the hand, with the button that sends | [`03-reader-hand-390x844.jpg`](./mockups/03-reader-hand-390x844.jpg) |
| Placing a Module (390x664) | [`04-build-place-390x664.jpg`](./mockups/04-build-place-390x664.jpg) |
| Supply during a Draft | [`05-supply-draft-390x844.jpg`](./mockups/05-supply-draft-390x844.jpg) |
| Landscape | [`06-landscape-844x390.jpg`](./mockups/06-landscape-844x390.jpg) |
| The table at 390x844, picking a Module, a main action on a card, a choice sheet, Log, More, six seats at 390x844 and 360x640 | [`07-more-screens-sheet.jpg`](./mockups/07-more-screens-sheet.jpg) |

What the pictures were checked for, and the result:

| Question | Answer |
| --- | --- |
| Can a person see the whole Base? | Yes. Six cells across give cards 59 px wide at 390x664: shape, Orbs and artwork show, titles do not. A tap reads any card |
| Can a person tell whose Base it is? | Yes: the title, the filled tab, and the colour of the stage |
| Can a person find and read the hand? | Yes: it is always in the same place, labelled, with each card's name as text |
| Can a person read a card's text? | Yes in the reader at 244 px and wider. Not on the table, and the table does not pretend to |
| What was changed after looking | Overlapping hand cards hid their names: the hand scrolls instead. The first stage was too low with the browser's bars: the short-screen rule was added. Six tabs with icons did not fit: six seats show numbers only. The "Fit" button lay on a place: it moves to the stage's header |

## Flows

| The player wants to | Steps |
| --- | --- |
| Look at their Base | Nothing: it is on the stage. From another Base: tap their tab, or "Your Base" |
| Look at an opponent's Base | Tap the opponent's tab, or swipe the stage. The header shows that player's counters, Orbs, achievements and hand size |
| Look closer at a Base | Pinch, then drag. "Fit" returns |
| Read the hand | Read the names in the dock. Tap a card for the reader; swipe for the next |
| Read Supply, the Deck count, the Discard | Tap Supply: all cards with names, the Deck count, the Discard's top card. Tap a card to read it. Tap Discard for the pile |
| Read a card anywhere | Tap it. A card named in the Log is a link that opens the reader |
| See what happened | The prompt shows the newest sentence. Tap Log for the rest, by turn |
| Check the score | The tabs show three counters for everyone. More lists all counters, targets and your Influences |
| Leave | More, Leave game, confirm |

### Decisions

Every decision starts at the prompt. A choice is always sent by a button with
a label, never by a tap on a card, a place or a player.

| Kind | Steps on a phone |
| --- | --- |
| Main action | The cards of your Base that have a box glow. Tap one: the reader shows it with one button for each of its boxes. Or press "Choose..." for a sheet that lists every box by card |
| Draft | The prompt's button opens Supply; the cards you may take glow. Tap one, read it, press "Draft ..." |
| Play an Agent, Discard, Resell | The cards that answer glow in the hand, or in Supply. Tap one, press its button. "Go on" and the like are buttons in the prompt |
| Build | The Modules you can build glow in the hand. Tap one, press "Build this Module". The stage shows your Base fitted around every place, as dashed outlines, and the hand gives its room to the Build bar. Tap a place: the Module lies there. The bar reads "Price 0 Credits, forms a yellow Orb, turn 1 of 2" with Back, Turn and "Confirm Build", the bar's only button that sends, and "List…", as in the prompt, which opens the list with "Do not Build" first, at the foot on a phone on its side |
| Choose one, defer, defence, order | A sheet shows the card in question 130 px wide, 64 to 72 on a short screen, its text as real text, and one button for each option. "Hide and look at the table" closes the sheet; the prompt opens it again |
| Target a player, exchange Stations | A sheet lists the players the options name, each with its counters and the engine's label on its button. An exchange can also be answered on the stage: the Stations glow, and the reader's button sends |
| Flip Stations | A sheet with one switch per Station and one "Confirm Stations" button, enabled when the chosen set is an option. The button says what it does: "Confirm: flip Bea’s and Cy’s Stations" |
| Steal a Module | The stage shows the first Base that has a candidate; candidates glow. Tap one, read it, press its button. The tabs of the Bases that hold one have a cyan edge. From a Base with none the prompt's button goes to one. "List…" lists every Module |
| Any other or new kind | A sheet with one button per option, named by the engine's label. No decision can be unplayable |

### Landscape

The same parts in two columns: tabs and stage at the left, prompt, hand and
bar at the right, 330 px wide. A sheet fills the right column, beside the Base
it is about, so the decision's sheet has no "Hide" there: Close does it. Close
stands at the left of the title, away from the buttons of the prompt under it.
The hand shows whole cards. The reader shows the card 170 px wide beside its
text as real text. Landscape is supported and is not the main arrangement.

## Architecture

### A separate phone table

| Option | Verdict |
| --- | --- |
| One table whose CSS and components fork on a viewport class (take 1) | Rejected. It touched 90 files, and every phone change could break the desktop table |
| A second table component for phones that shares the data layer | Chosen |
| A separate application or route | Rejected: one connection, one lobby and one build are enough |

`Table.tsx` already chooses between the picture table and the plain table. It
gains a third choice. `PictureTable` and its style sheets do not change, so
the desktop table cannot regress, and its browser tests run as they are.

| Point | Decision |
| --- | --- |
| Which table | `src/client/phone/shell.ts`: phone when the pointer is coarse and the window is under 768 px wide or at most 500 px high (a phone on its side). `?shell=phone` and `?shell=desk` override it. A narrow desktop window with a mouse and a tablet keep the desktop table; a small tablet under 768 px wide in portrait gets the phone table |
| Shared, unchanged | `connection.ts`; `App.tsx`, which only hands the server's refusal to the table; `Card` and `cards.ts`; `layoutOf`; `card-options.ts`; the Build reducer `build/selection.ts`; `modal-focus.ts`; the log sentences and their card links; the Help dialog; the headline of the result |
| New, in `src/client/phone/` | The components below. They import from `table/` and `cards/`; nothing there imports from `phone/` but `Table.tsx`, which chooses the table |
| Not reused | `BaseView` (its own drag, wheel and keys, and buttons that send), `Hand`, `Decisions`, `ZoomCard`, `motion.ts`. The phone table has no flying cards: a new card pulses once, and reduced motion removes that |

### Components

| Component | Does |
| --- | --- |
| `PhoneTable` | The grid of the four parts. Holds the interface state and the one function that sends |
| `SeatTabs` | A tab list of the players |
| `Stage`, `BaseCanvas` | The header and one Base drawn with `layoutOf` and `Card`. Fit, pinch, pan, the swipe between players, outlines and the preview of a Build |
| `Prompt` | The sentence for each kind of decision and the buttons for options without a card |
| `HandDock` | The scrolling row of card tops with names |
| `NavBar` | Supply, Discard, Log, More |
| `Sheet`, `CardGrid` | The bottom sheet with focus kept inside by `modal-focus.ts`; a grid of cards with names |
| `Reader` | The card carousel on native scroll snapping, the text view and the action bar |
| `DecisionSheet` | The generic list of options and the bodies for choice, target and Flip |
| `BuildBar` | The price, the Orbs, Back, Turn and Confirm, over `useBuild` |
| `LogSheet`, `MoreSheet`, `ResultSheet` | The log by turn; everyone's counters, Influences, Help, the report links; who won with what |
| `press.ts`, `LeaveButton` | The guard of a press that cannot be taken back, for `CommitButton` and for leaving; the dialog that confirms Leave game |
| `CommitButton`, `commit.ts` | The only code that calls `onDecide` |
| `ui.ts` | The interface state as a pure reducer |
| `gestures.ts` | Reads pointers on the stage: tap, drag, pinch |

### State

Interface state is local to `PhoneTable` and never reaches the server.

| State | Values |
| --- | --- |
| `shown` | The seat whose Base is on the stage. Starts as yours |
| `camera` | The zoom and the offset of the stage; a zoom of 1 is the fit |
| `sheet` | None, `supply`, `discard`, `log`, `more`, `decision`, `seen` or `result` |
| `alone` | Whether that sheet opened by itself, and so takes no touch at first |
| `reader` | None, or the group of cards and the instance of the one shown; it may lie over a sheet |
| `build` | The Module, place and turn, held by `useBuild` for one decision id |

The reader holds a card by its instance, not by its place in a list. When an
update removes that card, the reader keeps showing it, says where it went and
drops its button. It never puts another card under the player's finger.
While a finger is on the reader, the list of cards stays as it was when the
finger came down; the update is applied when the scroll has settled.

### A tap never sends by accident

Take 1 sent a choice when a card slid under a finger. These rules make that
impossible by construction:

1. **Only `CommitButton` sends.** Cards, places, tabs, players and switches
   only select or open. `CommitButton` exists in four places: the prompt, a
   sheet, the reader's bar and the Build bar. A unit test fails when any other file in
   `phone/` names `onDecide`.
2. **A button belongs to one decision.** It carries the decision id and the
   option id it was drawn with. A press is dropped when the pending decision
   has another id.
3. **A new button waits.** For 400 ms after a button is drawn, or 700 ms in
   a sheet or the reader, it is drawn muted and drops presses. A new decision
   starts the wait again, in an open sheet too. A finger already on its way,
   or a second tap on what opened the sheet or the reader, lands on nothing. A press counts only when the finger came down
   inside the button's own box, on a part of it that nothing covers; a
   browser's nearest-button correction does not count. What lies over a button,
   as "↑ more above", takes the tap itself and does nothing.
4. **Down and up on the same button.** The press counts when the pointer
   went down on the button after it was armed, and moved less than 10 px,
   and its click follows within 500 ms of the lift.
5. **One send per decision.** After a press every `CommitButton` is disabled
   until the next decision; an update of the same decision does not enable
   them. A lost connection enables them again once it is back.
6. **Updates do not move the player.** A new view is drawn at once, because it is the truth. But the table changes the Base in view or opens a decision's sheet by itself only when no finger is down, no sheet or reader is open, and either the last touch is 600 ms old or the last touch was the press that sent your own choice. In that last case the decision that follows is the answer to your press, and you are waiting for it. Otherwise the prompt pulses and waits for a tap. A sheet that opens by itself takes no touch at all for 700 ms: not its buttons, its switches, its cards, Close, Hide, nor a tap outside it. A hand you looked at and the result of the game send nothing, so their sheets open as soon as no sheet or reader is open; they too take no touch for 700 ms. The choice that follows a hand you looked at waits in the prompt. A screen that replaces another after a touch, as the lobby replaces the table, takes no touch for 700 ms either, nor does it take a touch that was already down when it came, however late that finger lifts.
7. **A gesture finishes.** A pan, pinch or swipe uses interface state only.
   When the Base changes under it, the fit is worked out again after the
   fingers lift.

### Gestures

| Where | Handling |
| --- | --- |
| Stage | `touch-action: none` and `gestures.ts`. One pointer that moves under 10 px and lifts within 500 ms is a tap. One pointer dragged sideways at the fitted size turns the page after 60 px. Two pointers pinch. A drag while zoomed pans |
| Hand, reader | The browser's own sideways scroll with scroll snapping. No code reads the touch. The hand never scrolls by itself: "Pick →" at its edge says where a card to pick lies out of view, and a tap on it scrolls there |
| Sheets | The browser's own scroll inside. The whole header but Close listens for a drag down. A swipe on "more above" or "Swipe up for more" scrolls the sheet |
| Page | `overscroll-behavior: none`, so a drag does not reload the page. The page's own pinch zoom stays on |

Every control is a real button with a name, at least 44 px in both
directions; a button that sends is at least 46 high. The sheets and the
reader are dialogs with the focus rules the desktop dialogs have.

## Decisions made

| Decision | Reason |
| --- | --- |
| The Base is always on screen; other things come over it as sheets | The Base is where the game is read. Take 1 hid it |
| Two taps to send a choice that names a card | Safety and reading come before speed. The second tap is always in the same place, at the bottom |
| Real text names under small cards | A title cannot be read under 72 px of card width |
| The hand scrolls and never overlaps | An overlapped fan hid every card but one in take 1 |
| No seat colours | The artwork's palette has no six more colours. Name, title and tab carry whose Base it is |
| No drag and drop, long press or double tap | None can be discovered, and each collides with scrolling or with the browser |
| No card motion on the phone table | The desktop motion is tied to the desktop layout. A pulse marks what is new |
| Tablets keep the desktop table | Take 1 measured it as close to usable at 768x1024. It is not this work |

## Known limits

Found in the review of the last row and left as they are.

- Placing a Module in a window as low as 360x340 is nearly blind, because the
  stage is 27 px high: use "List…" or a taller window.
- Several Resells in a row cost three taps each, and Supply must be opened
  again each time.
- The whole game in the browser tests is one fixed game for each size, so it
  does not meet every kind of decision.
- With six players at 750x340 the stage's title cuts a name ("Eve's Ba…"); the
  tab says whose Base it is.
- A name of 23 letters at 390x664 cuts the achievements at the right edge of
  the stage's header.
- The reader's text view leaves out a card's price and Orbs, so it does not say
  why a card does not glow.
- The unit test of "only `CommitButton` sends" looks for the name `onDecide` in
  `phone/`: a new file that calls `send` of `CommitContext` would pass it.

## Open questions for the operator

Each has a default, so the build does not wait.

| Question | Default |
| --- | --- |
| Is two taps per card choice acceptable, or should a glowing card in the hand send on one tap? | Two taps |
| Should a decision's sheet open by itself when the table is at rest? | Yes, under rule 6 |
| Should each player have a colour? | No |
| Is landscape needed at the first release? | Yes, as the last row, plain |
| Should a tablet in portrait get the phone table? | No: under 768 px only |
| Does "arch size override allowed" cover the rows of this plan? | Yes, up to 1,200 lines and 14 files, named in each pull request. P1 is the exception at about 2,200 lines and 15 files: it carries the shell, the gesture code, the style sheet and the test games every later row uses. P2 is a second exception at about 2,050 lines and 23 files: half is tests and CSS, and it moves `HandDock` and the browser tests' touch helper to their own files. P5 is a third exception at about 2,600 lines and 32 files: more than half is tests and CSS. P6 is a fourth exception at about 2,850 lines and 52 files, in three commits: the time of the browser tests, rule 6, and the row itself. Two fifths of it are tests, and one mounted sheet touches every sheet. P7 is a fifth exception at about 2,700 lines and 43 files, in four commits: the lobby double tap, the screens outside the table, landscape, and the fixes of its review. Half of it is tests, which repeat every flow at two landscape sizes, and landscape changes most style sheets. P8 is a sixth exception at about 2,100 lines and 40 files, in seven commits, the last three of them the fixes of its review: two thirds of it is tests, the player that plays a whole game by touch among them, and the time of the browser tests touches every phone spec |
