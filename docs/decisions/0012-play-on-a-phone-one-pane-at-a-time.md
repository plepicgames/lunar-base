# 0012. Play on a phone, one pane at a time

- **Date:** 2026-12-20
- **Status:** accepted

## Context and problem statement

The table is designed for a desktop window. On a phone its regions lie below
the screen, a place for a Module is a few pixels wide, and a tap on a card
does nothing. The measurements are in the
[mobile plan](../working/mobile/plan.md#findings). The operator wants the game
playable on most devices, by touch alone, with every card open to a touch. The
desktop table must stay as it is.

## Considered options

For the table:

- Shrink the desktop arrangement until it fits.
- Let the page scroll through all regions.
- Show one pane at a time, with what a player acts on always on screen.

For a touch on a card that answers a decision:

- It sends the option at once, and only a held touch opens the card.
- It opens the card, and a named button there sends the option.

For a phone on its side:

- Ask the player to turn it upright.
- Give it a layout of its own.

## Decision

**One pane at a time.** The window has one of four classes:

| Class | Window | Table |
| --- | --- | --- |
| `wide` | At least 1,024 px wide | Three columns, unchanged |
| `medium` | 640 to 1,023 px wide and at least 900 px high | The stacked table |
| `compact` | Under 640 px wide and more than 500 px high | The phone table |
| `short` | Under 1,024 px wide and 500 px high or less, or 640 to 1,023 px wide and under 900 px high | The phone table on its side |

`medium` began at 501 px of height until row M14 of the plan. Under 900 px the
stacked table had no height left for the Base with six seats, and nothing on
screen said that it lay below.

On the phone table the progress of every player, the decision, the hand and a
tab bar are always on screen. Base, Supply, Players and Log take turns in the
space that is left. A decision brings the pane it points at into view, and a
press on a tab wins over that until the next decision. Help, Leave game, the
report links, the version and the wordmark are in a fifth tab, Menu, and the
footer band is not drawn. `short` has the same parts in two columns, and over
500 px of height the pane above the decision and the hand.

**A touch opens, a button sends.** A tap on any card opens its zoom view, and
the view stays until the player closes it. When the card answers a decision,
the view holds one button with the engine's label, and that button sends the
option. A mouse and the keyboard work as before: a click sends at once. The
kind of input is read from the event, not from the width of the window.

## Rationale

A phone has no room for every region, and a shrunk table cannot be read or
pressed. A page that scrolls hides the decision or the hand while the player
looks at the Base. Cards on a phone are small and close together, so a tap
that sends at once would pick the wrong card now and then, and a held touch
cannot be discovered. The price is one more tap for each pick.

The operator chose the touch rule, the footer in Menu and the layout for a
phone on its side on 2026-12-20.

## Consequences

- The table's styles key on the class, which the client names in one place.
- The elements, their order, roles and names stay the same at every class, so
  the keyboard and the desktop tests are not affected.
- The four classes are tested at eleven viewports; see
  [Tests](../current/architecture.md#tests).
- The work is a stack of pull requests, merged from the bottom in one sitting,
  because each merge that changes the client ends the games in progress.
